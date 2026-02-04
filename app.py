from flask import Flask, render_template, request, jsonify
import joblib
import pandas as pd
import numpy as np
import os
import datetime

from sklearn.model_selection import train_test_split
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder, RobustScaler, label_binarize
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score, roc_curve

app = Flask(__name__)

@app.context_processor
def inject_now():
    return {'now': datetime.datetime.utcnow()}

# Load model saat aplikasi start
APP_ROOT = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(APP_ROOT, 'best_triage_model.joblib')
model = None

try:
    model = joblib.load(MODEL_PATH)
    print(f"✅ Model berhasil dimuat dari {MODEL_PATH}")
except Exception as e:
    print(f"❌ Error loading model: {e}")

# Mapping label triage (CLEAN NO EMOJIS)
TRIAGE_LABELS = {
    0: {
        'name': 'Tidak Urgen',
        'description': 'Pasien stabil, bisa rawat jalan. Tidak memerlukan penanganan segera.',
        'css_class': 'success',
        'icon': 'bi-emoji-smile',
        'recommendation': [
            'Jadwalkan konsultasi rawat jalan dengan dokter umum atau spesialis.',
            'Berikan resep obat untuk penanganan gejala di rumah.',
            'Edukasi pasien mengenai perawatan mandiri dan kapan harus kembali jika gejala memburuk.'
        ]
    },
    1: {
        'name': 'Kurang Urgen',
        'description': 'Kondisi ringan, dapat menunggu giliran dengan aman.',
        'css_class': 'info',
        'icon': 'bi-info-circle',
        'recommendation': [
            'Tempatkan pasien di area observasi.',
            'Lakukan pemeriksaan tanda-tanda vital secara berkala.',
            'Pertimbangkan pemeriksaan penunjang dasar (cek darah, urin) jika diperlukan.'
        ]
    },
    2: {
        'name': 'Urgensi (Gawat Tidak Darurat)',
        'description': 'Memerlukan perhatian medis dalam waktu dekat, namun tidak kritis.',
        'css_class': 'warning',
        'icon': 'bi-exclamation-triangle',
        'recommendation': [
            'Konsultasi dokter jaga IGD dalam 30-60 menit.',
            'Pasang akses intravena (infus) jika ada indikasi.',
            'Lakukan monitoring tanda vital dan siapkan pemeriksaan EKG jika ada keluhan dada.'
        ]
    },
    3: {
        'name': 'Emergensi / Resusitasi (Kritis)',
        'description': 'KRITIS! Kondisi mengancam nyawa atau berisiko cepat memburuk, butuh tindakan darurat segera.',
        'css_class': 'danger',
        'icon': 'bi-heart-pulse',
        'recommendation': [
            'AKTIFKAN KODE BIRU (CODE BLUE)! Panggil tim resusitasi.',
            'Mulai Resusitasi Jantung Paru (RJP) jika terjadi henti jantung.',
            'Lakukan tindakan penyelamatan nyawa segera: intubasi, defibrilasi, pemberian obat darurat.'
        ]
    }
}

def engineer_features(data):
    """
    Feature Engineering sesuai dengan training model
    """
    # Shock Index
    data['shock_index'] = data['heart_rate'] / data['systolic_blood_pressure']
    
    # Rate Pressure Product
    data['rate_pressure_product'] = data['heart_rate'] * data['systolic_blood_pressure']
    
    # Age Chronic Score
    data['age_chronic_score'] = data['age'] * (data['chronic_disease_count'] + 1)
    
    # Is Elderly (> 65 tahun)
    data['is_elderly'] = (data['age'] > 65).astype(int)
    
    # Hypoxia Risk (Saturasi O2 < 95%)
    data['hypoxia_risk'] = (data['oxygen_saturation'] < 95).astype(int)
    
    return data

@app.route('/', methods=['GET', 'POST'])
def index():
    result = None
    
    if request.method == 'POST':
        try:
            # Ambil data dari form
            input_data = {
                'age': float(request.form['age']),
                'heart_rate': float(request.form['heart_rate']),
                'systolic_blood_pressure': float(request.form['systolic_blood_pressure']),
                'oxygen_saturation': float(request.form['oxygen_saturation']),
                'body_temperature': float(request.form['body_temperature']),
                'pain_level': float(request.form['pain_level']),
                'chronic_disease_count': int(request.form['chronic_disease_count']),
                'previous_er_visits': int(request.form['previous_er_visits']),
                'arrival_mode': request.form['arrival_mode']
            }
            
            # Konversi ke DataFrame
            df = pd.DataFrame([input_data])
            
            # Cek apakah model tersedia
            if model is None:
                return render_template('500.html', error="Model tidak dapat dimuat. Silakan jalankan script retraining atau hubungi administrator."), 500
            
            # Feature Engineering
            df = engineer_features(df)
            
            # Prediksi
            prediction = model.predict(df)[0]
            probabilities = model.predict_proba(df)[0]
            confidence = max(probabilities) * 100
            
            # Ambil informasi label
            label_info = TRIAGE_LABELS.get(prediction, TRIAGE_LABELS[0])
            
            # Siapkan hasil untuk template
            result = {
                'level': int(prediction),
                'prediction': f"Level {prediction}: {label_info['name']}",
                'description': label_info['description'],
                'recommendation': label_info.get('recommendation', []),
                'confidence': f"{confidence:.2f}%",
                'css_class': label_info['css_class'],
                'input_data': input_data,
                'is_critical': prediction >= 3
            }

            # Simpan data baru ke CSV
            try:
                data_to_save = input_data.copy()
                data_to_save['triage_level'] = int(prediction)
                new_data_df = pd.DataFrame([data_to_save])
                
                # Pastikan urutan kolom sesuai dengan file CSV yang ada
                csv_path = os.path.join(app.root_path, 'synthetic_medical_triage.csv')
                header = pd.read_csv(csv_path, nrows=0).columns.tolist()
                new_data_df = new_data_df[header]

                new_data_df.to_csv(csv_path, mode='a', header=False, index=False)
            except Exception as e:
                print(f"❌ Error saving new data to CSV: {e}")
            
        except Exception as e:
            result = {
                'level': -1,
                'prediction': 'Error dalam Estimasi',
                'description': f'Terjadi kesalahan pemrosesan: {str(e)}',
                'confidence': '0%',
                'css_class': 'danger',
                'input_data': {},
                'is_critical': False
            }
    
    return render_template('index.html', result=result)

@app.route('/api/predict', methods=['POST'])
def api_predict():
    """
    API endpoint untuk prediksi (opsional, untuk integrasi mobile/external)
    """
    try:
        data = request.get_json()
        
        # Validasi input
        required_fields = ['age', 'heart_rate', 'systolic_blood_pressure', 
                          'oxygen_saturation', 'body_temperature', 'pain_level',
                          'chronic_disease_count', 'previous_er_visits', 'arrival_mode']
        
        for field in required_fields:
            if field not in data:
                return jsonify({'error': f'Missing field: {field}'}), 400
        
        # Konversi ke DataFrame
        df = pd.DataFrame([data])
        
        # Feature Engineering
        df = engineer_features(df)
        
        # Prediksi
        prediction = model.predict(df)[0]
        probabilities = model.predict_proba(df)[0]
        confidence = max(probabilities) * 100
        
        # Ambil informasi label
        label_info = TRIAGE_LABELS.get(prediction, TRIAGE_LABELS[0])
        
        return jsonify({
            'success': True,
            'level': int(prediction),
            'label': label_info['name'],
            'description': label_info['description'],
            'recommendation': label_info.get('recommendation', []),
            'confidence': f"{confidence:.2f}%",
            'is_critical': prediction >= 3
        })
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/analytics')
def analytics():
    """Analytics page with visualizations"""
    comparison = None

    try:
        img_dir = os.path.join(app.root_path, 'static', 'images')
        roc_path = os.path.join(img_dir, 'roc_compare.png')
        roc_available = os.path.exists(roc_path)

        data_path = os.path.join(app.root_path, 'synthetic_medical_triage.csv')
        if os.path.exists(data_path) and model is not None:
            df = pd.read_csv(data_path)
            if 'triage_level' in df.columns:
                X = df.drop(columns=['triage_level'])
                y = df['triage_level']

                X = engineer_features(X)

                X_train, X_test, y_train, y_test = train_test_split(
                    X, y, test_size=0.2, random_state=42, stratify=y
                )

                y_pred_xgb = model.predict(X_test)
                y_prob_xgb = model.predict_proba(X_test)

                categorical_cols = ['arrival_mode']
                numerical_cols = [c for c in X.columns if c not in categorical_cols]

                preprocessor = ColumnTransformer(
                    transformers=[
                        ('num', RobustScaler(), numerical_cols),
                        ('cat', OneHotEncoder(handle_unknown='ignore'), categorical_cols)
                    ]
                )

                lr_model = Pipeline(steps=[
                    ('preprocessor', preprocessor),
                    ('classifier', LogisticRegression(max_iter=2000, class_weight='balanced', n_jobs=None))
                ])
                lr_model.fit(X_train, y_train)
                y_pred_lr = lr_model.predict(X_test)
                y_prob_lr = lr_model.predict_proba(X_test)

                classes = np.unique(y_test)
                y_test_bin = label_binarize(y_test, classes=classes)

                auc_xgb = roc_auc_score(y_test_bin, y_prob_xgb, average='micro', multi_class='ovr')
                auc_lr = roc_auc_score(y_test_bin, y_prob_lr, average='micro', multi_class='ovr')

                comparison = {
                    'xgb_accuracy': float(accuracy_score(y_test, y_pred_xgb)),
                    'xgb_f1_macro': float(f1_score(y_test, y_pred_xgb, average='macro')),
                    'xgb_auc_micro': float(auc_xgb),
                    'lr_accuracy': float(accuracy_score(y_test, y_pred_lr)),
                    'lr_f1_macro': float(f1_score(y_test, y_pred_lr, average='macro')),
                    'lr_auc_micro': float(auc_lr),
                    'roc_image_available': bool(roc_available)
                }

                if not roc_available:
                    try:
                        import matplotlib
                        matplotlib.use('Agg')
                        import matplotlib.pyplot as plt

                        fpr_xgb, tpr_xgb, _ = roc_curve(y_test_bin.ravel(), y_prob_xgb.ravel())
                        fpr_lr, tpr_lr, _ = roc_curve(y_test_bin.ravel(), y_prob_lr.ravel())

                        plt.figure(figsize=(10, 6))
                        plt.plot(fpr_xgb, tpr_xgb, linewidth=2.5, label=f"XGBoost (AUC={auc_xgb:.3f})")
                        plt.plot(fpr_lr, tpr_lr, linewidth=2.5, label=f"Logistic Regression (AUC={auc_lr:.3f})")
                        plt.plot([0, 1], [0, 1], 'k--', linewidth=1.8, alpha=0.7)
                        plt.xlim([0.0, 1.0])
                        plt.ylim([0.0, 1.02])
                        plt.xlabel('False Positive Rate')
                        plt.ylabel('True Positive Rate')
                        plt.title('ROC Curve (Micro-Average)')
                        plt.grid(True, alpha=0.25)
                        plt.legend(loc='lower right', frameon=True)
                        plt.tight_layout()
                        plt.savefig(roc_path, dpi=160)
                        plt.close()
                        comparison['roc_image_available'] = True
                    except Exception:
                        comparison['roc_image_available'] = False
    except Exception:
        comparison = None

    return render_template('analytics.html', comparison=comparison)

@app.route('/about')
def about():
    """About page explaining the system"""
    return render_template('about.html')

@app.route('/panduan')
def panduan():
    """Triage guide page"""
    return render_template('panduan.html')

@app.route('/faq')
def faq():
    """FAQ page"""
    return render_template('faq.html')

@app.route('/contact')
def contact():
    """Contact page"""
    return render_template('contact.html')

@app.route('/dataset')
def dataset():
    """Dataset viewer page - renders the page structure"""
    # Kolom ini akan digunakan oleh template untuk membuat header tabel
    try:
        data_path = os.path.join(app.root_path, 'synthetic_medical_triage.csv')
        columns = pd.read_csv(data_path, nrows=0).columns.tolist()
        column_names = [col.replace('_', ' ').title() for col in columns]
    except Exception:
        columns = []
        column_names = []
    return render_template('dataset.html', columns=column_names, original_columns=columns)

@app.route('/api/data')
def api_data():
    """API endpoint for server-side processing of the dataset"""
    try:
        # Baca data dari CSV
        data_path = os.path.join(app.root_path, 'synthetic_medical_triage.csv')
        df = pd.read_csv(data_path)

        # Parameter dari DataTables
        draw = request.args.get('draw', type=int)
        start = request.args.get('start', type=int)
        length = request.args.get('length', type=int)
        search_value = request.args.get('search[value]', type=str)
        order_column_index = request.args.get('order[0][column]', type=int)
        order_dir = request.args.get('order[0][dir]', type=str)

        total_records = len(df)

        # Filtering / Search
        if search_value:
            search_value = search_value.lower()
            df_filtered = df[df.apply(lambda row: any(str(cell).lower().find(search_value) != -1 for cell in row), axis=1)]
        else:
            df_filtered = df

        records_filtered = len(df_filtered)

        # Sorting
        if order_column_index is not None and order_dir in ['asc', 'desc']:
            column_to_sort = df.columns[order_column_index]
            df_filtered = df_filtered.sort_values(by=column_to_sort, ascending=(order_dir == 'asc'))

        # Pagination
        df_paginated = df_filtered.iloc[start:start + length]

        # Format data untuk response JSON
        data = df_paginated.to_dict(orient='records')

        return jsonify({
            'draw': draw,
            'recordsTotal': total_records,
            'recordsFiltered': records_filtered,
            'data': data
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/health')
def health():
    """Health check endpoint untuk deployment"""
    return jsonify({
        'status': 'healthy',
        'model_loaded': model is not None
    })

@app.errorhandler(404)
def page_not_found(e):
    """404 error handler"""
    return render_template('404.html'), 404

if __name__ == '__main__':
    # Untuk development
    app.run(debug=True, host='0.0.0.0', port=5000)
