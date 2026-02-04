// Helper function to show toast
function showToast(message, type = 'info') {
    const toastContainer = document.querySelector('.toast-container');
    if (!toastContainer) return;

    const toastId = 'toast-' + Math.random().toString(36).substr(2, 9);
    const toastHTML = `
        <div id="${toastId}" class="toast align-items-center text-white bg-${type} border-0" role="alert" aria-live="assertive" aria-atomic="true">
            <div class="d-flex">
                <div class="toast-body">
                    ${message}
                </div>
                <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
            </div>
        </div>
    `;

    toastContainer.insertAdjacentHTML('beforeend', toastHTML);
    const toastElement = document.getElementById(toastId);
    const toast = new bootstrap.Toast(toastElement, { delay: 3000 });
    toast.show();
    toastElement.addEventListener('hidden.bs.toast', () => {
        toastElement.remove();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    "use strict";

    const header = document.querySelector('.main-header');
    const toggleHeader = function () {
        if (!header) return;
        window.scrollY > 10 ? header.classList.add('scrolled') : header.classList.remove('scrolled');
    };
    window.addEventListener('load', toggleHeader);
    document.addEventListener('scroll', toggleHeader);

    // Scroll to Top Button
    const scrollTop = document.querySelector('.scroll-to-top');
    if (scrollTop) {
        const toggleScrollTop = function() {
            window.scrollY > 100 ? scrollTop.classList.add('active') : scrollTop.classList.remove('active');
        }
        window.addEventListener('load', toggleScrollTop);
        document.addEventListener('scroll', toggleScrollTop);
        scrollTop.addEventListener('click', (e) => {
            e.preventDefault();
            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        });
    }

    const contactBtn = document.querySelector('[data-contact-submit]');
    if (contactBtn) {
        contactBtn.addEventListener('click', () => {
            const name = document.getElementById('contact_name');
            const email = document.getElementById('contact_email');
            const message = document.getElementById('contact_message');

            const hasAll = !!(name && name.value.trim() && email && email.value.trim() && message && message.value.trim());
            if (!hasAll) {
                showToast('Lengkapi nama, email, dan pesan sebelum mengirim.', 'danger');
                return;
            }

            showToast('Pesan siap dikirim. Terima kasih atas masukan Anda.', 'success');
            name.value = '';
            email.value = '';
            message.value = '';
        });
    }

    const HISTORY_KEY = 'triage_history_v1';
    const historyList = document.querySelector('[data-history-list]');
    const historyEmpty = document.querySelector('[data-history-empty]');
    const clearBtn = document.querySelector('[data-history-clear]');
    const exportBtn = document.querySelector('[data-history-export]');

    const triageForm = document.getElementById('triage-form');
    const triagePresetBtns = document.querySelectorAll('[data-triage-preset]');
    const triageExampleSelect = document.querySelector('[data-triage-example]');
    const skeletonSection = document.getElementById('skeleton-section');
    const resultSectionLive = document.getElementById('result-section');

    const triageFieldSpec = {
        age: { label: 'Usia', type: 'number', min: 0, max: 120 },
        arrival_mode: { label: 'Mode Kedatangan', type: 'select', required: true },
        heart_rate: { label: 'Detak Jantung', type: 'number', min: 20, max: 220 },
        systolic_blood_pressure: { label: 'Tekanan Darah', type: 'number', min: 50, max: 250 },
        body_temperature: { label: 'Suhu Tubuh', type: 'number', min: 30, max: 45 },
        oxygen_saturation: { label: 'Saturasi O2', type: 'range', min: 70, max: 100 },
        pain_level: { label: 'Skala Nyeri', type: 'range', min: 0, max: 10 },
        chronic_disease_count: { label: 'Jumlah Penyakit Kronis', type: 'number', min: 0, max: 20 },
        previous_er_visits: { label: 'Kunjungan IGD', type: 'number', min: 0, max: 50 }
    };

    const getErrorEl = (fieldId) => {
        const input = document.getElementById(fieldId);
        if (!input) return null;
        const existing = document.getElementById(`error-${fieldId}`);
        if (existing) return existing;
        const wrap = input.closest('.mb-3') || input.parentElement;
        if (!wrap) return null;
        const el = document.createElement('div');
        el.className = 'field-error';
        el.id = `error-${fieldId}`;
        wrap.appendChild(el);
        return el;
    };

    const setFieldError = (fieldId, message) => {
        const input = document.getElementById(fieldId);
        const err = getErrorEl(fieldId);
        if (!input || !err) return;
        if (message) {
            err.textContent = message;
            err.style.display = 'block';
            input.classList.add('is-invalid');
        } else {
            err.textContent = '';
            err.style.display = 'none';
            input.classList.remove('is-invalid');
        }
    };

    const validateField = (fieldId) => {
        const spec = triageFieldSpec[fieldId];
        const input = document.getElementById(fieldId);
        if (!spec || !input) return true;

        const raw = (input.value ?? '').toString().trim();
        if (input.hasAttribute('required') || spec.required) {
            if (!raw) {
                setFieldError(fieldId, `${spec.label} wajib diisi.`);
                return false;
            }
        }

        if (raw && (spec.type === 'number' || spec.type === 'range')) {
            const v = Number(raw);
            if (Number.isNaN(v)) {
                setFieldError(fieldId, `${spec.label} tidak valid.`);
                return false;
            }
            if (typeof spec.min === 'number' && v < spec.min) {
                setFieldError(fieldId, `${spec.label} minimal ${spec.min}.`);
                return false;
            }
            if (typeof spec.max === 'number' && v > spec.max) {
                setFieldError(fieldId, `${spec.label} maksimal ${spec.max}.`);
                return false;
            }
        }

        setFieldError(fieldId, '');
        return true;
    };

    const validateAll = () => {
        return Object.keys(triageFieldSpec).every((id) => validateField(id));
    };

    const attachRealtimeValidation = () => {
        Object.keys(triageFieldSpec).forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            getErrorEl(id);
            const handler = () => validateField(id);
            el.addEventListener('input', handler);
            el.addEventListener('change', handler);
            el.addEventListener('blur', handler);
        });
    };

    const applyPreset = (preset) => {
        if (!triageForm) return;

        const mild = {
            age: '28',
            arrival_mode: 'walk_in',
            heart_rate: '82',
            systolic_blood_pressure: '118',
            body_temperature: '36.7',
            oxygen_saturation: '98',
            pain_level: '2',
            chronic_disease_count: '0',
            previous_er_visits: '0'
        };
        const critical = {
            age: '72',
            arrival_mode: 'ambulance',
            heart_rate: '132',
            systolic_blood_pressure: '88',
            body_temperature: '39.1',
            oxygen_saturation: '82',
            pain_level: '8',
            chronic_disease_count: '2',
            previous_er_visits: '2'
        };
        const data = preset === 'critical' ? critical : mild;
        applyFormSnapshot(data);
        Object.keys(triageFieldSpec).forEach((id) => validateField(id));
        showToast(preset === 'critical' ? 'Preset kasus kritis dimuat.' : 'Preset kasus ringan dimuat.', 'success');
    };

    const TRIAGE_EXAMPLES = {
        l0_1: { target: 0, data: { age: '22', arrival_mode: 'walk_in', heart_rate: '78', systolic_blood_pressure: '122', body_temperature: '36.6', oxygen_saturation: '99', pain_level: '1', chronic_disease_count: '0', previous_er_visits: '0' } },
        l1_1: { target: 1, data: { age: '27', arrival_mode: 'walk_in', heart_rate: '96', systolic_blood_pressure: '118', body_temperature: '37.4', oxygen_saturation: '97', pain_level: '4', chronic_disease_count: '0', previous_er_visits: '0' } },
        l2_1: { target: 2, data: { age: '45', arrival_mode: 'wheelchair', heart_rate: '112', systolic_blood_pressure: '140', body_temperature: '38.5', oxygen_saturation: '94', pain_level: '6', chronic_disease_count: '1', previous_er_visits: '1' } },
        l3_1: { target: 3, data: { age: '70', arrival_mode: 'ambulance', heart_rate: '132', systolic_blood_pressure: '98', body_temperature: '39.0', oxygen_saturation: '88', pain_level: '8', chronic_disease_count: '2', previous_er_visits: '2' } }
    };

    const applyExample = (key) => {
        const ex = TRIAGE_EXAMPLES[key];
        if (!ex) return;
        applyFormSnapshot(ex.data);
        Object.keys(triageFieldSpec).forEach((id) => validateField(id));
        showToast(`Contoh validasi dimuat. Target: Level ${ex.target}.`, 'info');
        const formSection = document.getElementById('form-section');
        if (formSection) formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const getHistory = () => {
        try {
            const raw = localStorage.getItem(HISTORY_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr : [];
        } catch {
            return [];
        }
    };

    const setHistory = (items) => {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
    };

    const exportCsv = () => {
        const items = getHistory();
        if (!items.length) {
            showToast('Tidak ada riwayat untuk diexport.', 'info');
            return;
        }

        const cols = [
            'timestamp',
            'level',
            'confidence',
            'age',
            'arrival_mode',
            'heart_rate',
            'systolic_blood_pressure',
            'body_temperature',
            'oxygen_saturation',
            'pain_level',
            'chronic_disease_count',
            'previous_er_visits'
        ];

        const esc = (v) => {
            const s = (v ?? '').toString().replace(/\r?\n/g, ' ').trim();
            if (s.includes('"') || s.includes(',') || s.includes(';')) return `"${s.replace(/"/g, '""')}"`;
            return s;
        };

        const rows = [cols.join(',')];
        items.forEach((it) => {
            const f = it.form || {};
            const row = [
                esc(fmtTime(it.ts)),
                esc(it.levelText || ''),
                esc(it.confidence || ''),
                esc(f.age),
                esc(f.arrival_mode),
                esc(f.heart_rate),
                esc(f.systolic_blood_pressure),
                esc(f.body_temperature),
                esc(f.oxygen_saturation),
                esc(f.pain_level),
                esc(f.chronic_disease_count),
                esc(f.previous_er_visits)
            ];
            rows.push(row.join(','));
        });

        const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const d = new Date();
        const pad = (n) => n.toString().padStart(2, '0');
        const fname = `triage_history_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.csv`;
        a.href = url;
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    };

    const fmtTime = (ts) => {
        const d = new Date(ts);
        return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    };

    const readFormSnapshot = () => {
        const ids = [
            'age',
            'arrival_mode',
            'heart_rate',
            'systolic_blood_pressure',
            'body_temperature',
            'oxygen_saturation',
            'pain_level',
            'chronic_disease_count',
            'previous_er_visits'
        ];
        const data = {};
        ids.forEach((id) => {
            const el = document.getElementById(id);
            if (el) data[id] = el.value;
        });
        return data;
    };

    const applyFormSnapshot = (data) => {
        Object.entries(data || {}).forEach(([id, value]) => {
            const el = document.getElementById(id);
            if (el) el.value = value;
        });
        const ox = document.getElementById('oxygen_saturation');
        const oxd = document.getElementById('oxygen_display');
        if (ox && oxd) oxd.textContent = `${ox.value}%`;
        const pain = document.getElementById('pain_level');
        const paind = document.getElementById('pain_display');
        if (pain && paind) paind.textContent = `${pain.value}`;
    };

    const renderHistory = () => {
        if (!historyList) return;
        const items = getHistory();
        historyList.innerHTML = '';

        if (historyEmpty) historyEmpty.style.display = items.length ? 'none' : 'block';

        items.forEach((item, idx) => {
            const row = document.createElement('div');
            row.className = 'history-item';
            row.innerHTML = `
                <div class="history-meta">
                    <div class="history-title">${item.levelText || 'Assessment'}</div>
                    <div class="history-subtitle">${fmtTime(item.ts)} • Kepercayaan: ${item.confidence || '-'} </div>
                </div>
                <div class="history-actions">
                    <button type="button" class="btn btn-outline-secondary btn-sm" data-history-load="${idx}">Muat Data</button>
                    <button type="button" class="btn btn-outline-secondary btn-sm" data-history-remove="${idx}">Hapus</button>
                </div>
            `;
            historyList.appendChild(row);
        });

        historyList.querySelectorAll('[data-history-load]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const i = Number(btn.getAttribute('data-history-load'));
                const itemsNow = getHistory();
                const item = itemsNow[i];
                if (!item) return;
                applyFormSnapshot(item.form);
                showToast('Data dari riwayat dimuat.', 'success');
                const formSection = document.getElementById('form-section');
                if (formSection) formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        });

        historyList.querySelectorAll('[data-history-remove]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const i = Number(btn.getAttribute('data-history-remove'));
                const itemsNow = getHistory();
                itemsNow.splice(i, 1);
                setHistory(itemsNow);
                renderHistory();
            });
        });
    };

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            setHistory([]);
            renderHistory();
            showToast('Riwayat dihapus.', 'info');
        });
    }

    if (exportBtn) {
        exportBtn.addEventListener('click', exportCsv);
    }

    if (triagePresetBtns && triagePresetBtns.length) {
        triagePresetBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                const preset = btn.getAttribute('data-triage-preset');
                applyPreset(preset);
            });
        });
    }

    if (triageExampleSelect) {
        triageExampleSelect.addEventListener('change', () => {
            const key = triageExampleSelect.value;
            if (!key) return;
            applyExample(key);
        });
    }

    if (triageForm) {
        attachRealtimeValidation();
        triageForm.addEventListener('submit', (e) => {
            const ok = validateAll();
            if (!ok) {
                e.preventDefault();
                showToast('Periksa kembali input yang belum valid.', 'danger');
                return;
            }

            if (resultSectionLive) resultSectionLive.style.display = 'none';
            if (skeletonSection) {
                skeletonSection.style.display = 'block';
                setTimeout(() => {
                    skeletonSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 100);
            }
        });
    }

    const resultSection = document.getElementById('result-section');
    if (resultSection) {
        const resultCard = resultSection.querySelector('.result-card');
        if (resultCard) resultCard.classList.add('result-animate');
        const badgeEl = resultSection.querySelector('.result-level-badge');
        if (badgeEl) badgeEl.classList.add('badge-animate');
        const detailsEl = resultSection.querySelector('.result-details');
        if (detailsEl) detailsEl.classList.add('details-animate');

        const badge = resultSection.querySelector('.result-level-badge');
        const confidenceEl = resultSection.querySelector('.detail-item span');
        const levelText = badge ? badge.textContent.replace(/\s+/g, ' ').trim() : 'Assessment';
        const confidence = confidenceEl ? confidenceEl.textContent.trim() : '';

        const entry = {
            ts: Date.now(),
            levelText,
            confidence,
            form: readFormSnapshot()
        };
        const items = getHistory();
        items.unshift(entry);
        setHistory(items.slice(0, 10));

        const bar = resultSection.querySelector('.progress-bar-fill');
        if (bar) {
            const w = bar.style.width;
            bar.style.width = '0%';
            requestAnimationFrame(() => {
                bar.style.width = w;
            });
        }

        if (confidenceEl) {
            const raw = confidenceEl.textContent.trim();
            const target = Number(raw.replace('%', ''));
            if (!Number.isNaN(target)) {
                const start = performance.now();
                const duration = 900;
                const tick = (t) => {
                    const p = Math.min(1, (t - start) / duration);
                    const val = target * p;
                    confidenceEl.textContent = `${val.toFixed(2)}%`;
                    if (p < 1) requestAnimationFrame(tick);
                };
                confidenceEl.textContent = '0.00%';
                requestAnimationFrame(tick);
            }
        }
    }

    renderHistory();

});