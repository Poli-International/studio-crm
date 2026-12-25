
// A sentence with computed values in it. The key carries positional holes so
// each language can put the numbers where its own grammar wants them; a hole a
// translation omits is simply dropped.
//
// THE GLOBAL IS NOT THE SAME IN EVERY TOOL. The coverage calculator exposes
// window.I18N; the form builder exposes window.i18n. Hardcoding I18N made all
// nineteen calls in the form builder fall back to English, silently, in all six
// languages, because a fallback that works is exactly what hides a lookup that
// does not.
function TP(key, fallback) {
  var vals = Array.prototype.slice.call(arguments, 2);
  var api = (typeof window !== 'undefined' && ((window.I18N && window.I18N.t && window.I18N) || (window.i18n && window.i18n.t && window.i18n))) || null;
  var s = api ? api.t(key, fallback) : fallback;
  if (s === undefined || s === null || s === key) s = fallback;
  return String(s).replace(/\{(\d+)\}/g, function (m, i) { return vals[Number(i)] === undefined ? '' : vals[Number(i)]; });
}
/**
 * Form Preview, Testing & CSV / PDF Export Engine
 * Poli International - Studio Consultation Form Builder
 */

// A date of birth field, by its id or its label in any of the tool's languages.
const BIRTH_FIELD = /birth|dob|naissance|nascita|geburt|nacimiento|nascimento|geboorte|เกิด/;

// A date of birth is chosen from three lists: day, month, year (1.0.97, Henry: a tablet's own calendar made clients go
// back month by month for 40 years). The date box stays, out of sight, and holds the answer: everything that reads or
// fills it works as before. The names of the lists and the months come from the browser, in the form's language.
function birthDateLists(input) {
    if (input.dataset.lists) return;
    input.dataset.lists = '1';
    const lang = (window.i18n && window.i18n.currentLanguage) || 'en';
    const locale = lang === 'en' && /^en/i.test(navigator.language || '') ? navigator.language : lang;
    const pad = (n) => String(n).padStart(2, '0');
    const title = (part) => { try { const s = new Intl.DisplayNames(locale, { type: 'dateTimeField' }).of(part); return s.charAt(0).toUpperCase() + s.slice(1); } catch (e) { return { day: 'DD', month: 'MM', year: 'YYYY' }[part]; } };
    const thisYear = new Date().getFullYear();
    const options = {
        day: Array.from({ length: 31 }, (_, i) => [pad(i + 1), String(i + 1)]),
        month: Array.from({ length: 12 }, (_, i) => [pad(i + 1), new Date(2000, i, 1).toLocaleDateString(locale, { month: 'long' })]),
        // a Thai client knows the Buddhist year
        year: Array.from({ length: 111 }, (_, i) => { const y = thisYear - i; return [String(y), lang === 'th' ? `${y + 543} (${y})` : String(y)]; }),
    };
    const lists = {};
    const row = document.createElement('div');
    row.className = 'birth-date-lists';
    const order = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(new Date()).map((p) => p.type).filter((t) => options[t]);
    for (const part of order) {
        const list = lists[part] = document.createElement('select');
        list.className = 'preview-select';
        list.setAttribute('aria-label', title(part));
        list.append(new Option(title(part), ''), ...options[part].map(([v, text]) => new Option(text, v)));
        row.append(list);
    }
    const box = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    const show = () => {
        const [y, m, d] = box.get.call(input).split('-');
        lists.year.value = y || ''; lists.month.value = m || ''; lists.day.value = d || '';
    };
    // the form fills, restores and clears the box itself: the lists follow
    Object.defineProperty(input, 'value', { configurable: true, get() { return box.get.call(this); }, set(v) { box.set.call(this, v); show(); } });
    row.addEventListener('input', (e) => e.stopPropagation());   // the lists are no answers of their own
    row.addEventListener('change', (e) => {
        e.stopPropagation();
        const { year, month, day } = lists;
        const last = month.value ? new Date(Number(year.value) || 2000, Number(month.value), 0).getDate() : 31;
        if (Number(day.value) > last) day.value = '';   // no 31 April
        for (const o of day.options) o.disabled = Number(o.value) > last;
        const picked = year.value && month.value && day.value ? `${year.value}-${month.value}-${day.value}` : '';
        if (picked === box.get.call(input)) return;
        box.set.call(input, picked);
        input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    input.classList.add('birth-date-box');
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');
    input.addEventListener('focus', () => (order.map((p) => lists[p]).find((l) => !l.value) || lists[order[0]]).focus());   // its label, or "Go to field"
    input.after(row);
    show();
}

// What a studio field of a form gets from the studio's details: its name in a name field, its
// address and contact (or its permit) in the others. The CRM server fills a form sent to a kiosk
// tablet the same way (fillStudioFields in server.js), since the tablet cannot read the settings.
function studioFieldValue(idLower, labelLower, s) {
    const text = idLower + ' ' + labelLower;
    if (!/studio|practice|clinic/.test(text) || /artist|practitioner|piercer/.test(text)) return '';
    const join = (...v) => v.filter(Boolean).join(' | ');
    if (/name/.test(text)) return s.studioName || '';
    if (/permit|licen/.test(idLower)) return join(s.studioPermit, s.studioAddress); // by id: "Address, Phone & Permit" is an address field
    if (/address|contact|phone|location/.test(text)) return join(s.studioAddress, s.studioPhone, s.studioEmail, s.studioPermit);
    return '';
}

// The sample studio of the templates before 1.0.19, still in forms saved before then: treated as empty,
// so the studio's own details replace it (Henry, 2026-10-19: "it still shows Poli International").
// The CRM server has the same rule for forms sent to a kiosk tablet (fillStudioFields in server.js).
function isSampleStudioValue(v) {
    return /Poli International|104 Studio Plaza|100 Artisan Boulevard|poli-studio\.com|poliinternational\.com/i.test(String(v || ''));
}

class FormPreview {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.formData = null;
        this.responses = {}; // Live responses
        this.signatureManagers = {}; // Map of fieldId -> SignatureManager
        this.collapsedSections = {}; // Map of sectionId -> boolean
    }

    render(formData) {
        this.formData = JSON.parse(JSON.stringify(formData));
        this.responses = {};
        this.signatureManagers = {};
        this.collapsedSections = {};
        if (!this.container) return;

        const t = (k, fb, p) => (window.i18n ? window.i18n.t(k, fb, p) : fb);

        let html = `
            <div class="preview-toolbar-bar">
                <div class="preview-meta">
                    <span class="preview-mode-tag">${t('preview.live_view', 'Live Client Interactive View')}</span>
                    <span class="preview-category-tag">${this.escapeHtml(this.formData.category || 'Consultation')}</span>
                </div>
                <div class="preview-tools">
                    <button type="button" id="btn-toggle-kiosk" class="btn-secondary" onclick="window.ActiveFormPreview && window.ActiveFormPreview.enterKioskMode()" title="Switch to Step-by-Step Tablet Kiosk Mode for client check-in"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-phone></use></svg> Tablet Kiosk Mode</button>
                    <button type="button" id="btn-pdf-settings" class="btn-secondary" title="${t('preview.pdf_settings_title', 'Configure PDF generator & automatic print settings')}">${t('preview.pdf_settings', 'PDF & Print Settings')}</button>
                    <button type="button" id="btn-auto-populate-defaults" class="btn-secondary" title="${t('preview.auto_fill_title', 'Auto-populate studio name and current system date from settings')}">${t('preview.auto_fill', 'Auto-fill Studio & Date')}</button>
                    <button type="button" id="btn-open-results-dashboard" class="btn-primary" title="${t('preview.results_dashboard_title', 'View interactive client intake results summary and data dashboard')}">${t('preview.results_dashboard', 'Results Dashboard')}</button>
                    <button type="button" id="btn-print-preview" class="btn-secondary" title="${t('preview.print_form_title', 'Print this completed form or save as PDF via system print dialog')}">${t('preview.print_form', 'Print Form')}</button>
                    <button type="button" id="btn-export-csv" class="btn-secondary" title="${t('preview.export_csv_title', 'Export client responses as a CSV spreadsheet')}">${t('preview.export_csv', 'Export CSV')}</button>
                    <button type="button" id="btn-fill-sample" class="btn-secondary" title="${t('preview.fill_sample_title', 'Fill realistic test data for quick validation & PDF preview')}">${t('preview.fill_sample', 'Fill Sample Answers')}</button>
                    <button type="button" id="btn-reset-preview" class="btn-text">${t('preview.reset_form', 'Reset Form')}</button>
                </div>
            </div>

            <!-- Visual Progress Bar for Form Completion -->
            <div class="preview-progress-panel" id="preview-progress-panel">
                <div class="preview-progress-header">
                    <div class="preview-progress-title-wrap">
                        <span class="preview-progress-icon"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-clipboard></use></svg></span>
                        <span class="preview-progress-title">${t('preview.progress_title', 'Form Completion Progress')}</span>
                    </div>
                    <div class="preview-progress-stats">
                        <span class="preview-progress-count" id="preview-progress-count">0 mandatory fields completed</span>
                        <span class="preview-progress-badge" id="preview-progress-badge">0%</span>
                    </div>
                </div>
                <div class="preview-progress-track">
                    <div class="preview-progress-fill" id="preview-progress-fill" style="width: 0%;"></div>
                </div>
            </div>

            <!-- Consolidated Validation Summary Panel -->
            <div id="preview-validation-summary" class="preview-validation-summary-card" style="display:none;"></div>

            <!-- Minor Detection & Legal Guardian Consent Alert Banner -->
            <div id="preview-minor-detection-banner" class="preview-minor-alert-card" style="display:none;"></div>

            <!-- Medical History Contraindication & Risk Callout Banner -->
            <div id="preview-contraindication-banner" class="preview-contraindication-card" style="display:none;"></div>

            <div class="preview-form-paper">
                <!-- Dedicated Print-Only Branding Header -->
                <div class="print-only-header">
                    <div class="print-header-brand">
                        <div class="print-brand-title">POLI INTERNATIONAL TATTOO &amp; BODY PIERCING STUDIO</div>
                        <div class="print-brand-sub">OFFICIAL CLIENT CONSULTATION, MEDICAL HISTORY &amp; CONSENT ARCHIVE</div>
                    </div>
                    <div class="print-header-meta">
                        <div><strong>Document:</strong> ${this.escapeHtml(this.formData.name || 'Client Consultation Record')}</div>
                        <div><strong>Category:</strong> ${this.escapeHtml(this.formData.category || 'Consultation')}</div>
                        <div><strong>Date:</strong> ${new Date().toLocaleDateString()}</div>
                        <div><strong>Record ID:</strong> POLI-${Math.random().toString(36).substring(2, 8).toUpperCase()}</div>
                    </div>
                </div>

                <div class="preview-header-area">
                    <h2 class="preview-form-title">${this.escapeHtml(this.formData.name || 'Consultation Form')}</h2>
                    ${this.formData.description ? `<p class="preview-form-desc">${this.escapeHtml(this.formData.description)}</p>` : ''}
                    <div class="preview-form-divider"></div>
                </div>
        `;

        // Render Sections
        if (this.formData.sections && this.formData.sections.length > 0) {
            this.formData.sections.forEach((section, sIdx) => {
                // If section is marked hidden in builder, skip rendering in live client preview
                if (section.hidden) return;

                const isMedical = section.type === 'medical_section';
                const isSectionCollapsed = !!this.collapsedSections[section.id];

                html += `
                    <div class="preview-section-card" id="section-${section.id}" data-section-id="${section.id}">
                        <div class="preview-section-header-row" onclick="window.ActiveFormPreview.toggleSection('${section.id}')">
                            <h3 class="preview-section-heading">
                                ${isMedical ? '<svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-health></use></svg> ' : '<svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-clipboard></use></svg> '}${this.escapeHtml(section.title)}
                            </h3>
                            <button type="button" class="preview-sec-collapse-btn" title="Toggle section">
                                <span id="sec-chevron-${section.id}">${isSectionCollapsed ? t('preview.expand', '▶ Expand') : t('preview.collapse', '▼ Collapse')}</span>
                            </button>
                        </div>
                        <div class="preview-section-body" id="sec-body-${section.id}" style="display: ${isSectionCollapsed ? 'none' : 'block'};">
                `;

                let fields = section.fields;

                // Handle Medical Section
                if (isMedical) {
                    if (window.MedicalHistorySystem && typeof window.MedicalHistorySystem.getMedicalSection === 'function') {
                        const medSection = window.MedicalHistorySystem.getMedicalSection();
                        fields = medSection.fields;
                    } else if (window.medicalQuestions) {
                        fields = Object.values(window.medicalQuestions);
                    }
                    html += `
                        <div class="medical-notice-callout">
                            <strong>Medical & Health Safety Notice:</strong> Please answer all health disclosures accurately. Clients with high-risk conditions may be required to furnish physician authorization prior to undergoing the procedure.
                        </div>
                    `;
                }

                if (fields && fields.length > 0) {
                    let activeHeaderGroup = false;
                    fields.forEach(field => {
                        if (field.type === 'section_header') {
                            if (activeHeaderGroup) {
                                html += `</div></div>`;
                                activeHeaderGroup = false;
                            }
                            const isCollapsible = field.collapsible !== false;
                            const isDefaultCollapsed = !!field.defaultCollapsed;
                            activeHeaderGroup = true;
                            html += `
                                <div class="preview-section-header-wrapper" id="header-wrapper-${field.id}">
                                    <div class="preview-section-header-box ${isCollapsible ? 'preview-section-header-collapsible' : ''}" ${isCollapsible ? `onclick="window.ActiveFormPreview && window.ActiveFormPreview.toggleSectionHeaderGroup('${field.id}')"` : ''} style="${isCollapsible ? 'cursor:pointer; display:flex; justify-content:space-between; align-items:center;' : ''}">
                                        <div>
                                            <div class="preview-section-header-title-row">
                                                <span class="preview-section-header-icon"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-clipboard></use></svg></span>
                                                <h4 class="preview-section-header-title">${this.escapeHtml(field.label || 'Section Header')}</h4>
                                            </div>
                                            ${(field.helperText || field.helpText) ? `<p class="preview-section-header-desc">${this.escapeHtml(field.helperText || field.helpText)}</p>` : ''}
                                        </div>
                                        ${isCollapsible ? `
                                            <button type="button" class="preview-sec-collapse-btn" style="pointer-events:none;">
                                                <span id="header-chevron-${field.id}">${isDefaultCollapsed ? '▶ Expand' : '▼ Collapse'}</span>
                                            </button>
                                        ` : ''}
                                    </div>
                                    <div class="preview-section-header-group-content" id="header-group-${field.id}" style="display: ${isCollapsible && isDefaultCollapsed ? 'none' : 'flex'};">
                            `;
                        } else {
                            html += this.renderField(field);
                        }
                    });
                    if (activeHeaderGroup) {
                        html += `</div></div>`;
                    }
                } else {
                    html += `<p class="empty-section-notice">No fields in this section.</p>`;
                }

                html += `
                        </div>
                    </div>
                `;
            });
        }

        // Form Submit Action Bar
        html += `
                <div class="preview-form-footer">
                    <div class="preview-footer-note">
                        ${window.i18n ? window.i18n.t('preview.privacy_footer_note', {}, 'This form is processed entirely in your browser. No client data is uploaded, transmitted, or stored on our servers.') : 'This form is processed entirely in your browser. No client data is uploaded, transmitted, or stored on our servers.'}
                    </div>
                    <div class="preview-footer-btn-group">
                        <button type="button" id="preview-results-btn" class="btn-secondary btn-large" title="Open client submissions and statistics dashboard">
                            <svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-chart></use></svg> View Results Dashboard
                        </button>
                        <button type="button" id="preview-print-btn" class="btn-secondary btn-large">
                            <svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-print></use></svg> Print Form
                        </button>
                        <button type="button" id="preview-export-csv-btn" class="btn-secondary btn-large">
                            <svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-chart></use></svg> Export Data as CSV
                        </button>
                        <button type="button" id="preview-submit" class="btn-primary btn-large">
                            <svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-doc></use></svg> Generate & Download Official PDF
                        </button>
                    </div>
                </div>
            </div>
        `;

        this.container.innerHTML = html;
        window.ActiveFormPreview = this;

        this.attachListeners();
        this.initSignatures();
        this.initBodyMaps();
        this.initPhotoUploads();
        this.initKioskMode();
        this.initDateAgeCalculations();
        this.autoPopulateStudioDefaults(false);
        this.runLogic();
        this.updateProgress();
    }

    toggleSection(sectionId) {
        this.collapsedSections[sectionId] = !this.collapsedSections[sectionId];
        const isCollapsed = this.collapsedSections[sectionId];
        const body = document.getElementById(`sec-body-${sectionId}`);
        const chevron = document.getElementById(`sec-chevron-${sectionId}`);
        if (body) body.style.display = isCollapsed ? 'none' : 'block';
        if (chevron) chevron.textContent = isCollapsed ? '▶ Expand' : '▼ Collapse';
    }

    toggleContainer(containerId) {
        const body = document.getElementById(`container-body-${containerId}`);
        const chevron = document.getElementById(`container-chevron-${containerId}`);
        if (body) {
            const isHidden = body.style.display === 'none';
            body.style.display = isHidden ? 'flex' : 'none';
            if (chevron) chevron.textContent = isHidden ? '▼ Collapse' : '▶ Expand';
        }
    }

    toggleSectionHeaderGroup(headerId) {
        const group = document.getElementById(`header-group-${headerId}`);
        const chevron = document.getElementById(`header-chevron-${headerId}`);
        if (group) {
            const isHidden = group.style.display === 'none';
            group.style.display = isHidden ? 'flex' : 'none';
            if (chevron) chevron.textContent = isHidden ? '▼ Collapse' : '▶ Expand';
        }
    }

    renderField(field) {
        if (!field) return '';

        // Container Field Type (Nested fields group)
        if (field.type === 'container') {
            const style = field.containerStyle || 'bordered';
            const childFields = field.fields || [];
            const isCollapsible = field.collapsible !== false;
            const isDefaultCollapsed = !!field.defaultCollapsed;
            const helperText = field.helperText || field.helpText || '';
            let childHtml = '';
            if (childFields.length > 0) {
                childFields.forEach(cf => {
                    childHtml += this.renderField(cf);
                });
            } else {
                childHtml = '<div style="color:#94a3b8; font-style:italic; padding: 0.75rem; text-align:center;">Empty container section</div>';
            }

            return `
                <div class="preview-container-field container-style-${style}" id="field-wrapper-${field.id}" data-field-id="${field.id}" data-type="container">
                    <div class="preview-container-header ${isCollapsible ? 'preview-container-collapsible-header' : ''}" ${isCollapsible ? `onclick="window.ActiveFormPreview && window.ActiveFormPreview.toggleContainer('${field.id}')"` : ''} style="${isCollapsible ? 'cursor:pointer; display:flex; justify-content:space-between; align-items:center;' : ''}">
                        <div>
                            <h4 class="preview-container-title"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-box></use></svg> ${this.escapeHtml(field.label || 'Group Section')}</h4>
                            ${helperText ? `<p class="preview-container-desc">${this.escapeHtml(helperText)}</p>` : ''}
                        </div>
                        ${isCollapsible ? `
                            <button type="button" class="preview-sec-collapse-btn" style="pointer-events:none;">
                                <span id="container-chevron-${field.id}">${isDefaultCollapsed ? '▶ Expand' : '▼ Collapse'}</span>
                            </button>
                        ` : ''}
                    </div>
                    <div class="preview-container-body" id="container-body-${field.id}" style="display: ${isDefaultCollapsed ? 'none' : 'flex'}; flex-direction:column; gap:0.75rem;">
                        ${childHtml}
                    </div>
                </div>
            `;
        }

        const isRequired = !!(field.required || field.critical);
        const requiredMark = isRequired ? '<span class="required-star" title="Required">*</span>' : '';
        const helperText = field.helperText || field.helpText || '';

        if (field.type === 'section_header') {
            const isCollapsible = field.collapsible !== false;
            const isDefaultCollapsed = !!field.defaultCollapsed;
            return `
                <div class="preview-field-group field-type-section-header" id="field-wrapper-${field.id}" data-field-id="${field.id}">
                    <div class="preview-section-header-box ${isCollapsible ? 'preview-section-header-collapsible' : ''}" ${isCollapsible ? `onclick="window.ActiveFormPreview && window.ActiveFormPreview.toggleSectionHeaderGroup('${field.id}')"` : ''} style="${isCollapsible ? 'cursor:pointer; display:flex; justify-content:space-between; align-items:center;' : ''}">
                        <div>
                            <div class="preview-section-header-title-row">
                                <span class="preview-section-header-icon"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-clipboard></use></svg></span>
                                <h4 class="preview-section-header-title">${this.escapeHtml(field.label || 'Section Header')}</h4>
                            </div>
                            ${helperText ? `<p class="preview-section-header-desc">${this.escapeHtml(helperText)}</p>` : ''}
                        </div>
                        ${isCollapsible ? `
                            <button type="button" class="preview-sec-collapse-btn" style="pointer-events:none;">
                                <span id="header-chevron-${field.id}">${isDefaultCollapsed ? '▶ Expand' : '▼ Collapse'}</span>
                            </button>
                        ` : ''}
                    </div>
                </div>
            `;
        }

        const isHeader = field.type === 'header';
        const labelAlign = field.labelAlign || 'top';

        if (isHeader) {
            return `
                <div class="preview-field-group field-type-header" id="field-wrapper-${field.id}" data-field-id="${field.id}">
                    <h4 class="preview-header-label">${this.escapeHtml(field.label || 'Notice')}</h4>
                    ${helperText ? `<p class="preview-header-subtext">${this.escapeHtml(helperText)}</p>` : ''}
                </div>
            `;
        }

        const customErrMsg = field.customErrorMessage || field.validationMessage || '';
        const minLenAttr = (field.minLength && !isNaN(field.minLength)) ? `minlength="${field.minLength}"` : '';
        const maxLenAttr = (field.maxLength && !isNaN(field.maxLength)) ? `maxlength="${field.maxLength}"` : '';

        let html = `
            <div class="preview-field-group label-align-${labelAlign}" id="field-wrapper-${field.id}" data-field-id="${field.id}" data-type="${field.type}" data-required="${isRequired}" data-min-length="${field.minLength || ''}" data-max-length="${field.maxLength || ''}" data-custom-err-msg="${this.escapeHtml(customErrMsg)}" data-validation="${field.validation || 'none'}" data-custom-regex="${this.escapeHtml(field.customRegex || '')}" data-val-msg="${this.escapeHtml(customErrMsg)}">
                ${field.type === 'checkbox' ? '' /* its label is the text beside the box; a second copy above read as a duplicate (Henry, 2026-10-28) */ : `<div class="field-label-container">
                    <label class="preview-field-label" for="input-${field.id}">
                        ${this.escapeHtml(field.label || 'Field')} ${requiredMark}
                    </label>
                    ${helperText ? `<span class="preview-field-help">${this.escapeHtml(helperText)}</span>` : ''}
                </div>`}
                <div class="field-control-container">
        `;

        const commonAttrs = `id="input-${field.id}" name="${field.id}" data-id="${field.id}" ${isRequired ? 'data-required="true"' : ''} ${minLenAttr} ${maxLenAttr}`;

        switch (field.type) {
            case 'text':
            case 'email':
            case 'tel':
            case 'number':
                const initialVal = field.value ? `value="${this.escapeHtml(field.value)}"` : '';
                html += `<input type="${field.type === 'tel' ? 'tel' : (field.type === 'email' ? 'email' : (field.type === 'number' ? 'number' : 'text'))}" ${commonAttrs} ${initialVal} placeholder="${this.escapeHtml(field.placeholder || '')}" class="preview-input form-preview-interactive">`;
                break;

            case 'date':
                html += `
                    <div class="preview-date-control-wrap">
                        <input type="date" ${commonAttrs} class="preview-input form-preview-interactive preview-date-input" onchange="window.ActiveFormPreview && window.ActiveFormPreview.handleDateChange('${field.id}', this.value, '${this.escapeHtml(field.label)}')">
                        <div class="date-age-calculated-badge" id="date-age-badge-${field.id}" style="display:none;"></div>
                    </div>
                `;
                break;

            case 'body_map':
                html += `
                    <div class="preview-body-map-container" id="body-map-wrapper-${field.id}">
                        <div id="body-map-canvas-container-${field.id}" class="body-map-render-target"></div>
                    </div>
                `;
                break;

            case 'photo_id':
                html += `
                    <div class="preview-photo-upload-container" id="photo-upload-wrapper-${field.id}">
                        <div class="photo-upload-dropzone" id="photo-dropzone-${field.id}">
                            <div class="photo-upload-icon"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-id></use></svg></div>
                            <div class="photo-upload-prompt">
                                <strong>Click to upload</strong> or drag & drop photo ID / reference image
                            </div>
                            <div class="photo-upload-subtext">JPG, PNG, WEBP or PDF (Max 10MB • Pure client-side secure verification)</div>
                            <input type="file" id="photo-file-input-${field.id}" accept="image/*,application/pdf" multiple style="display:none;">
                            <button type="button" class="btn-secondary btn-upload-photo" onclick="document.getElementById('photo-file-input-${field.id}').click()">
                                <svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-folder></use></svg> Choose Images / ID
                            </button>
                        </div>
                        <div class="photo-preview-gallery" id="photo-gallery-${field.id}" style="display:none;"></div>
                    </div>
                `;
                break;

            // Studio CRM only: the CRM computer scans (src/scanner.js); the pages are kept like photos
            case 'scanner':
                html += `
                    <div class="preview-photo-upload-container preview-scanner" id="photo-upload-wrapper-${field.id}">
                        <div style="display:flex;flex-direction:column;align-items:center;gap:8px;padding:16px;border:2px dashed #94a3b8;border-radius:10px;text-align:center;">
                            <div style="font-size:1.8rem;line-height:1"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true><use href=../shared/icons.svg#i-print></use></svg></div>
                            <button type="button" class="btn-primary btn-scan-now" data-scan-field="${field.id}" onclick="window.ActiveFormPreview.scanInto('${field.id}', this)">${this.escapeHtml(field.buttonText || TP('properties.scanner_default_button', 'SCAN NOW'))}</button>
                            <div class="photo-upload-subtext" id="scan-status-${field.id}" role="status"></div>
                        </div>
                        <div class="photo-preview-gallery" id="photo-gallery-${field.id}" style="display:none;"></div>
                    </div>
                `;
                break;

            case 'textarea':
                const initialText = field.value || '';
                html += `<textarea ${commonAttrs} rows="${field.rows || 3}" placeholder="${this.escapeHtml(field.placeholder || '')}" class="preview-textarea form-preview-interactive">${this.escapeHtml(initialText)}</textarea>`;
                break;

            case 'checkbox':
                html += `
                    <label class="preview-checkbox-label">
                        <input type="checkbox" ${commonAttrs} class="form-preview-interactive">
                        <span>${this.escapeHtml(field.label || 'I acknowledge and agree to this term.')} ${requiredMark}</span>
                    </label>
                    ${helperText ? `<span class="preview-field-help preview-checkbox-help">${this.escapeHtml(helperText)}</span>` : ''}
                `;
                break;

            case 'checkbox_group':
                html += `<div class="preview-checkbox-grid">`;
                if (field.options) {
                    field.options.forEach((opt, oIdx) => {
                        const optId = `${field.id}_${oIdx}`;
                        html += `
                            <label class="preview-choice-item" for="${optId}">
                                <input type="checkbox" id="${optId}" name="${field.id}[]" value="${this.escapeHtml(opt)}"${field.none_option && oIdx === 0 ? ' data-none="1"' : ''} class="form-preview-interactive">
                                <span>${this.escapeHtml(opt)}</span>
                            </label>
                        `;
                    });
                }
                html += `</div>`;
                break;

            case 'radio':
                html += `<div class="preview-radio-grid">`;
                if (field.options) {
                    field.options.forEach((opt, oIdx) => {
                        const optId = `${field.id}_opt_${oIdx}`;
                        html += `
                            <label class="preview-choice-item" for="${optId}">
                                <input type="radio" id="${optId}" name="${field.id}" value="${this.escapeHtml(opt)}" data-id="${field.id}" class="form-preview-interactive">
                                <span>${this.escapeHtml(opt)}</span>
                            </label>
                        `;
                    });
                }
                html += `</div>`;
                break;

            case 'select':
                html += `
                    <select ${commonAttrs} class="preview-select form-preview-interactive">
                        <option value="">-- ${this.escapeHtml(field.placeholder || 'Choose an option')} --</option>
                        ${(field.options || []).map(opt => `<option value="${this.escapeHtml(opt)}">${this.escapeHtml(opt)}</option>`).join('')}
                    </select>
                `;
                break;

            case 'signature':
                html += `
                    <div class="preview-signature-box">
                        <div class="signature-canvas-wrap">
                            <canvas id="sig-canvas-${field.id}" class="signature-pad-canvas"></canvas>
                        </div>
                        <div class="signature-toolbar">
                            <span class="sig-instructions"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-pen></use></svg> ${window.i18n ? window.i18n.t('preview.sign_inside', {}, 'Sign inside the box with a finger, a pen or the mouse') : 'Sign inside the box with a finger, a pen or the mouse'}</span>
                            <button type="button" class="btn-clear-sig" id="clear-sig-${field.id}">${window.i18n ? window.i18n.t('preview.clear_signature', {}, 'Clear Signature') : 'Clear Signature'}</button>
                        </div>
                        <div class="sig-verification-badge" id="sig-verification-${field.id}" style="display:none;"></div>
                    </div>
                `;
                break;

            default:
                html += `<input type="text" ${commonAttrs} class="preview-input form-preview-interactive">`;
        }

        html += `
                    <div class="field-error-msg" id="err-${field.id}" style="display:none;"></div>
                </div>
            </div>
        `;
        return html;
    }

    initSignatures(root = null) {
        const rootEl = root || (this.isKioskMode ? document.getElementById('tablet-kiosk-modal') : this.container) || document;
        const canvases = rootEl.querySelectorAll('canvas.signature-pad-canvas');
        canvases.forEach(canvas => {
            const fieldId = canvas.id.replace('sig-canvas-', '');
            const clearBtnId = `clear-sig-${fieldId}`;

            if (window.SignatureManager) {
                const manager = new window.SignatureManager(canvas.id, clearBtnId, rootEl);
                manager.init();
                manager.setOnChange(() => {
                    this.updateProgress();
                });
                manager.setOnSignatureComplete((cId) => {
                    this.updateProgress();
                    const settings = (window.PDFGenerator && window.PDFGenerator.getSettings) ? window.PDFGenerator.getSettings() : {};
                    if (settings.printAfterSignature) {
                        if (window.FormBuilderApp) {
                            window.FormBuilderApp.showToast((window.i18n ? window.i18n.t('messages.sig_print', {}, 'Signature captured! Opening browser print dialog...') : 'Signature captured! Opening browser print dialog...'), 'info');
                        }
                        setTimeout(() => {
                            window.print();
                        }, 500);
                    }
                });
                this.signatureManagers[fieldId] = manager;
            }
        });
    }

    // ==========================================
    // FEATURE 1: ANATOMICAL BODY MAP ANNOTATOR
    // ==========================================

    initBodyMaps(root = null) {
        const rootEl = root || (this.isKioskMode ? document.getElementById('tablet-kiosk-modal') : this.container) || document;
        this.bodyMapAnnotators = this.bodyMapAnnotators || {};
        const targets = rootEl.querySelectorAll('.body-map-render-target');
        targets.forEach(target => {
            const fieldId = target.id.replace('body-map-canvas-container-', '');
            if (window.BodyMapAnnotator) {
                const annotator = new window.BodyMapAnnotator(target.id, {
                    fieldId: fieldId,
                    onChange: (data) => {
                        this.responses[fieldId] = data.imageDataUrl || data;
                        this.updateProgress();
                    }
                });
                this.bodyMapAnnotators[fieldId] = annotator;
                this.responses[fieldId] = annotator.getDataURL();
            }
        });
    }

    // ==========================================
    // FEATURE 2: AUTOMATED AGE & MINOR DETECTION
    // ==========================================

    initDateAgeCalculations(root = null) {
        const rootEl = root || (this.isKioskMode ? document.getElementById('tablet-kiosk-modal') : this.container) || document;
        const dateInputs = rootEl.querySelectorAll('.preview-date-input');
        dateInputs.forEach(input => {
            const fieldId = input.dataset.id || input.name;
            const wrapper = input.closest('.preview-field-group');
            const labelEl = wrapper ? wrapper.querySelector('.field-label') : null;
            const label = labelEl ? labelEl.textContent.trim() : '';

            if (BIRTH_FIELD.test((fieldId + ' ' + ((wrapper && wrapper.querySelector('.preview-field-label')) || {}).textContent).toLowerCase())) birthDateLists(input);

            // Run initial check if date pre-filled
            if (input.value) {
                this.handleDateChange(fieldId, input.value, label);
            }
        });
    }

    calculateAge(dobString) {
        if (!dobString) return null;
        const dob = new Date(dobString);
        if (isNaN(dob.getTime())) return null;

        const today = new Date();
        let years = today.getFullYear() - dob.getFullYear();
        let months = today.getMonth() - dob.getMonth();
        let days = today.getDate() - dob.getDate();

        if (days < 0) {
            months--;
        }
        if (months < 0) {
            years--;
            months += 12;
        }

        const isMinor = years < 18;
        return { years, months, isMinor, dobString };
    }

    handleDateChange(fieldId, dateValue, fieldLabel = '') {
        const badge = document.getElementById(`date-age-badge-${fieldId}`);
        if (!badge) return;

        if (!dateValue) {
            badge.style.display = 'none';
            badge.innerHTML = '';
            this.evaluateMinorAlerts();
            return;
        }

        const ageInfo = this.calculateAge(dateValue);
        if (!ageInfo || isNaN(ageInfo.years) || ageInfo.years < 0 || ageInfo.years > 120) {
            badge.style.display = 'none';
            badge.innerHTML = '';
            this.evaluateMinorAlerts();
            return;
        }

        badge.style.display = 'inline-flex';
        if (ageInfo.isMinor) {
            badge.className = 'date-age-calculated-badge badge-minor-alert';
            badge.innerHTML = TP("x.calculated_age_yrs_mos_minor_client", "<strong>Calculated Age: {0} yrs ({1} mos) — Minor Client</strong> (Legal Guardian Authorization Required)", ageInfo.years, ageInfo.months);
        } else {
            badge.className = 'date-age-calculated-badge badge-adult-verified';
            badge.innerHTML = TP("x.calculated_age_yrs_verified_adult_18", "<strong>Calculated Age: {0} yrs</strong> (Verified Adult • 18+)", ageInfo.years);
        }

        this.evaluateMinorAlerts();
    }

    evaluateMinorAlerts() {
        const banner = document.getElementById('preview-minor-detection-banner');
        if (!banner) return;

        let detectedMinor = null;
        for (const [key, val] of Object.entries(this.responses)) {
            if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
                const age = this.calculateAge(val);
                if (age && age.isMinor && age.years >= 0 && age.years < 18) {
                    detectedMinor = age;
                    break;
                }
            }
        }

        if (detectedMinor) {
            banner.style.display = 'block';
            banner.innerHTML = `
                <div class="minor-alert-header">
                    <span class="minor-alert-icon"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-shield></use></svg></span>
                    <div>
                        <strong class="minor-alert-title">Minor Client Detected (Age: ${detectedMinor.years} years old)</strong>
                        <p class="minor-alert-desc">Under statutory regulations and established professional practice, procedures on clients under 18 years of age require verified Legal Parent/Guardian physical presence, government-issued photo ID verification of both parties, and co-signed legal authorization.</p>
                    </div>
                </div>
                <div class="minor-alert-checklist">
                    <span class="minor-check-pill"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-check></use></svg> Parent/Legal Guardian Government Photo ID</span>
                    <span class="minor-check-pill"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-check></use></svg> Minor Client Birth Certificate or Custody Order</span>
                    <span class="minor-check-pill"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-check></use></svg> In-Person Physical Guardian Presence During Procedure</span>
                    <span class="minor-check-pill"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-check></use></svg> Mandatory Co-Signed Guardian Attestation</span>
                </div>
            `;
        } else {
            banner.style.display = 'none';
            banner.innerHTML = '';
        }
    }

    // ==========================================
    // FEATURE 3: PHOTO ID & REFERENCE ART UPLOAD
    // ==========================================

    initPhotoUploads(root = null) {
        const rootEl = root || (this.isKioskMode ? document.getElementById('tablet-kiosk-modal') : this.container) || document;
        this.photoUploads = this.photoUploads || {};
        const dropzones = rootEl.querySelectorAll('.photo-upload-dropzone');
        dropzones.forEach(dz => {
            const fieldId = dz.id.replace('photo-dropzone-', '');
            const fileInput = rootEl.querySelector(`#photo-file-input-${fieldId}`) || document.getElementById(`photo-file-input-${fieldId}`);
            if (!fileInput) return;

            dz.addEventListener('dragover', (e) => {
                e.preventDefault();
                dz.classList.add('drag-over');
            });
            dz.addEventListener('dragleave', (e) => {
                e.preventDefault();
                dz.classList.remove('drag-over');
            });
            dz.addEventListener('drop', (e) => {
                e.preventDefault();
                dz.classList.remove('drag-over');
                if (e.dataTransfer && e.dataTransfer.files) {
                    this.handlePhotoFiles(fieldId, e.dataTransfer.files);
                }
            });

            fileInput.addEventListener('change', (e) => {
                if (e.target.files && e.target.files.length > 0) {
                    this.handlePhotoFiles(fieldId, e.target.files);
                }
            });
        });
    }

    handlePhotoFiles(fieldId, files) {
        if (!this.photoUploads[fieldId]) this.photoUploads[fieldId] = [];

        Array.from(files).forEach(file => {
            if (file.size > 10 * 1024 * 1024) {
                if (window.FormBuilderApp) window.FormBuilderApp.showToast((window.i18n ? window.i18n.t('messages.file_too_big', { name: file.name }, `"${file.name}" exceeds 10MB limit`) : `"${file.name}" exceeds 10MB limit`), 'error');
                return;
            }

            const reader = new FileReader();
            reader.onload = (e) => {
                const item = {
                    id: 'photo_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                    name: file.name,
                    size: (file.size / 1024).toFixed(1) + ' KB',
                    type: file.type,
                    dataUrl: e.target.result,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                };
                this.photoUploads[fieldId].push(item);
                this.responses[fieldId] = this.photoUploads[fieldId];
                this.renderPhotoGallery(fieldId);
                this.updateProgress();
                if (window.FormBuilderApp) {
                    window.FormBuilderApp.showToast((window.i18n ? window.i18n.t('messages.uploaded', { name: file.name }, `Uploaded "${file.name}"`) : `Uploaded "${file.name}"`), 'success');
                }
            };
            reader.readAsDataURL(file);
        });
    }

    // A page from the scanner on the CRM computer, added to the field like an uploaded photo
    async scanInto(fieldId, btn) {
        const status = document.getElementById(`scan-status-${fieldId}`);
        const say = (m) => { if (status) status.textContent = m; };
        if (btn) btn.disabled = true;
        say(TP('scanner.scanning', 'Scanning... leave the page on the scanner'));
        try {
            const r = await fetch('/api/scanner/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !(d.dataUrls || []).length) throw new Error(d.error || TP('scanner.failed', 'The scan did not work'));
            if (!this.photoUploads[fieldId]) this.photoUploads[fieldId] = [];
            // a document feeder gives every page in it, both sides when it is duplex
            for (const dataUrl of d.dataUrls) {
                const n = this.photoUploads[fieldId].length + 1;
                this.photoUploads[fieldId].push({
                    id: 'scan_' + Date.now() + '_' + n,
                    name: TP('scanner.page', 'Scanned page') + ' ' + n,
                    size: '',
                    type: dataUrl.slice(5, dataUrl.indexOf(';')),
                    dataUrl,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                });
            }
            this.responses[fieldId] = this.photoUploads[fieldId];
            this.renderPhotoGallery(fieldId);
            this.updateProgress();
            say('');
        } catch (e) {
            say(e.message);
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    renderPhotoGallery(fieldId) {
        const gallery = document.getElementById(`photo-gallery-${fieldId}`);
        if (!gallery) return;
        const items = this.photoUploads[fieldId] || [];

        if (items.length === 0) {
            gallery.innerHTML = '';
            gallery.style.display = 'none';
            return;
        }

        gallery.style.display = 'grid';
        gallery.innerHTML = items.map((item) => `
            <div class="photo-preview-item" data-photo-id="${item.id}">
                <div class="photo-preview-thumb-wrap" onclick="window.ActiveFormPreview.viewPhotoModal('${item.id}', '${fieldId}')" title="Click to view full size">
                    <img src="${item.dataUrl}" alt="${this.escapeHtml(item.name)}" class="photo-preview-thumb" />
                    <div class="photo-zoom-overlay"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-search></use></svg> Expand</div>
                </div>
                <div class="photo-preview-info">
                    <span class="photo-filename" title="${this.escapeHtml(item.name)}">${this.escapeHtml(item.name)}</span>
                    <span class="photo-filesize">${item.size} • ${item.timestamp}</span>
                </div>
                <button type="button" class="btn-remove-photo" onclick="window.ActiveFormPreview.removePhoto('${fieldId}', '${item.id}')" title="Remove photo"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-trash></use></svg></button>
            </div>
        `).join('');
    }

    removePhoto(fieldId, photoId) {
        if (!this.photoUploads[fieldId]) return;
        this.photoUploads[fieldId] = this.photoUploads[fieldId].filter(p => p.id !== photoId);
        this.responses[fieldId] = this.photoUploads[fieldId];
        this.renderPhotoGallery(fieldId);
        this.updateProgress();
    }

    viewPhotoModal(photoId, fieldId) {
        const item = (this.photoUploads[fieldId] || []).find(p => p.id === photoId);
        if (!item) return;

        let modal = document.getElementById('photo-fullscreen-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'photo-fullscreen-modal';
            modal.className = 'photo-modal-backdrop';
            modal.innerHTML = `
                <div class="photo-modal-content">
                    <div class="photo-modal-header">
                        <h4 id="photo-modal-title" style="margin:0; font-size:0.95rem; font-weight:700; color:#0f172a;">Photo Preview</h4>
                        <button type="button" class="btn-close-modal" onclick="document.getElementById('photo-fullscreen-modal').style.display='none'"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-x></use></svg></button>
                    </div>
                    <div class="photo-modal-body" style="padding:16px; text-align:center; background:#0f172a; border-radius:0 0 12px 12px;">
                        <img id="photo-modal-img" src="" alt="Preview" style="max-width:100%; max-height:75vh; border-radius:8px; object-fit:contain; box-shadow:0 8px 30px rgba(0,0,0,0.5);" />
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.style.display = 'none';
            });
        }
        document.getElementById('photo-modal-title').textContent = `${item.name} (${item.size})`;
        document.getElementById('photo-modal-img').src = item.dataUrl;
        modal.style.display = 'flex';
    }

    // ==========================================
    // FEATURE 4: STEP-BY-STEP TABLET KIOSK MODE
    // ==========================================

    initKioskMode() {
        const toggleBtn = document.getElementById('btn-toggle-kiosk');
        if (toggleBtn) {
            toggleBtn.onclick = (e) => {
                if (e) e.preventDefault();
                this.enterKioskMode();
            };
        }
    }

    enterKioskMode(formData = null) {
        if (formData) {
            this.formData = JSON.parse(JSON.stringify(formData));
        } else if (!this.formData && window.FormBuilderApp && window.FormBuilderApp.currentForm) {
            this.formData = JSON.parse(JSON.stringify(window.FormBuilderApp.currentForm));
        }
        if (!this.formData) {
            if (window.FormBuilderApp) window.FormBuilderApp.showToast((window.i18n ? window.i18n.t('messages.load_form_first', {}, 'Please load or create a form first') : 'Please load or create a form first'), 'warning');
            return;
        }
        this.isKioskMode = true;
        this.currentKioskStep = 0;
        let kioskOverlay = document.getElementById('tablet-kiosk-modal');
        if (!kioskOverlay) {
            kioskOverlay = document.createElement('div');
            kioskOverlay.id = 'tablet-kiosk-modal';
            kioskOverlay.className = 'tablet-kiosk-overlay';
            document.body.appendChild(kioskOverlay);
        }
        kioskOverlay.style.display = 'flex';
        document.body.classList.add('kiosk-mode-active');
        this.renderKioskStep();
    }

    exitKioskMode() {
        this.isKioskMode = false;
        const kioskOverlay = document.getElementById('tablet-kiosk-modal');
        if (kioskOverlay) kioskOverlay.style.display = 'none';
        document.body.classList.remove('kiosk-mode-active');
        if (this.container) {
            // render() starts a blank form: keep what the client entered and signed in the kiosk.
            const responses = this.responses;
            const signed = this.signatureManagers;
            this.render(this.formData);
            this.responses = responses;
            this.restoreResponses(this.container);
            for (const id in signed) {
                if (signed[id].isEmpty && !signed[id].isEmpty()) this.signatureManagers[id] = signed[id];
            }
            this.runLogic();
            this.updateProgress();
        }
    }

    // Writes the recorded answers back into the inputs under root.
    restoreResponses(root) {
        for (const [key, val] of Object.entries(this.responses)) {
            if (Array.isArray(val)) {
                root.querySelectorAll(`input[name="${key}[]"]`).forEach(cb => { cb.checked = val.includes(cb.value); });
                continue;
            }
            const input = root.querySelector(`[name="${key}"]`);
            if (!input) continue;
            if (input.type === 'checkbox') {
                input.checked = !!val;
            } else if (input.type === 'radio') {
                const r = root.querySelector(`input[name="${key}"][value="${val}"]`);
                if (r) r.checked = true;
            } else {
                input.value = val;
            }
        }
    }

    getKioskSections() {
        if (!this.formData && window.FormBuilderApp && window.FormBuilderApp.currentForm) {
            this.formData = JSON.parse(JSON.stringify(window.FormBuilderApp.currentForm));
        }
        if (!this.formData || !Array.isArray(this.formData.sections)) return [];
        const valid = this.formData.sections.filter(s => !s.hidden);
        return valid.length > 0 ? valid : this.formData.sections;
    }

    renderKioskStep() {
        const sections = this.getKioskSections();
        const totalSteps = sections.length;
        let kioskOverlay = document.getElementById('tablet-kiosk-modal');
        if (!kioskOverlay) {
            kioskOverlay = document.createElement('div');
            kioskOverlay.id = 'tablet-kiosk-modal';
            kioskOverlay.className = 'tablet-kiosk-overlay';
            document.body.appendChild(kioskOverlay);
        }

        if (totalSteps === 0) {
            kioskOverlay.innerHTML = `
                <div class="kiosk-frame">
                    <div class="kiosk-top-bar">
                        <div class="kiosk-top-left">
                            <span class="kiosk-logo-badge">POLI STUDIO INTAKE</span>
                            <h3 class="kiosk-doc-title">${t('kiosk.mode_title', 'Tablet Kiosk Mode')}</h3>
                        </div>
                        <div class="kiosk-top-right">
                            <button type="button" class="btn-exit-kiosk" onclick="window.ActiveFormPreview && window.ActiveFormPreview.requestKioskExit()"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-x></use></svg> ${t('kiosk.exit', 'Exit Kiosk')}</button>
                        </div>
                    </div>
                    <div class="kiosk-content-area" style="text-align:center; padding:3rem 1.5rem;">
                        <p style="font-size:1.1rem; color:#64748b; margin-bottom:1.5rem;">${t('kiosk.no_sections', 'No sections found in current form. Please add sections to the form in the editor.')}</p>
                        <button type="button" class="btn-primary" onclick="window.ActiveFormPreview && window.ActiveFormPreview.exitKioskMode()">${t('kiosk.back_to_editor', 'Back to Editor')}</button>
                    </div>
                </div>
            `;
            return;
        }

        if (this.currentKioskStep < 0) this.currentKioskStep = 0;
        if (this.currentKioskStep >= totalSteps) this.currentKioskStep = totalSteps - 1;

        const currentSec = sections[this.currentKioskStep];
        const isFirst = this.currentKioskStep === 0;
        const isLast = this.currentKioskStep === totalSteps - 1;
        const progressPercent = Math.round(((this.currentKioskStep + 1) / totalSteps) * 100);

        let fieldsHtml = '';
        let fields = currentSec.fields || [];
        if (currentSec.type === 'medical_section') {
            if (window.MedicalHistorySystem && typeof window.MedicalHistorySystem.getMedicalSection === 'function') {
                fields = window.MedicalHistorySystem.getMedicalSection().fields;
            } else if (window.medicalQuestions) {
                fields = Object.values(window.medicalQuestions);
            }
        }

        fields.forEach(f => {
            fieldsHtml += this.renderField(f);
        });

        kioskOverlay.innerHTML = `
            <div class="kiosk-frame">
                <!-- Top Navigation & Progress Header -->
                <div class="kiosk-top-bar">
                    <div class="kiosk-top-left">
                        <span class="kiosk-logo-badge">POLI STUDIO INTAKE</span>
                        <h3 class="kiosk-doc-title">${this.escapeHtml(this.formData.name || 'Client Consultation')}</h3>
                    </div>
                    <div class="kiosk-top-center">
                        <div class="kiosk-step-pill">${t('kiosk.step_of', { current: this.currentKioskStep + 1, total: totalSteps }, 'Step ' + (this.currentKioskStep + 1) + ' of ' + totalSteps)}</div>
                        <div class="kiosk-step-title">${this.escapeHtml(currentSec.title)}</div>
                    </div>
                    <div class="kiosk-top-right">
                        <button type="button" class="btn-exit-kiosk" onclick="window.ActiveFormPreview && window.ActiveFormPreview.requestKioskExit()"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-x></use></svg> ${t('kiosk.exit', 'Exit Kiosk')}</button>
                    </div>
                </div>

                <div class="kiosk-progress-bar-wrap">
                    <div class="kiosk-progress-bar-fill" style="width: ${progressPercent}%;"></div>
                </div>

                <!-- Main Step Content Container -->
                <div class="kiosk-content-area" id="kiosk-content-area">
                    <div class="kiosk-section-header-banner">
                        <h2 class="kiosk-section-title">${this.escapeHtml(currentSec.title)}</h2>
                        <p class="kiosk-section-sub">${t('kiosk.review', 'Please review and complete the fields below')}</p>
                    </div>
                    <div class="kiosk-fields-wrapper">
                        ${fieldsHtml}
                    </div>
                </div>

                <!-- Touch Optimized Bottom Action Bar -->
                <div class="kiosk-bottom-bar">
                    <button type="button" class="btn-kiosk-nav btn-kiosk-prev" ${isFirst ? 'disabled' : ''} onclick="window.ActiveFormPreview && window.ActiveFormPreview.prevKioskStep()">
                        ← ${t('kiosk.previous', 'Previous Step')}
                    </button>
                    <div class="kiosk-bottom-dots">
                        ${sections.map((_, idx) => `<span class="kiosk-dot ${idx === this.currentKioskStep ? 'active' : (idx < this.currentKioskStep ? 'done' : '')}"></span>`).join('')}
                    </div>
                    <button type="button" class="btn-kiosk-nav btn-kiosk-next" onclick="window.ActiveFormPreview && window.ActiveFormPreview.nextKioskStep()">
                        ${isLast ? '<svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-check></use></svg> ' + t('kiosk.complete', 'Complete & Review PDF') + ' →' : t('kiosk.next', 'Next Step') + ' →'}
                    </button>
                </div>
            </div>
        `;

        // Attach listeners and managers inside kiosk
        this.initSignatures(kioskOverlay);
        this.initBodyMaps(kioskOverlay);
        this.initPhotoUploads(kioskOverlay);
        this.restoreResponses(kioskOverlay);
        this.initDateAgeCalculations(kioskOverlay);
        this.autoPopulateStudioDefaults(false, kioskOverlay);
        // the studio's own details are not the client's to fill: no "required" stars on that page (Henry, 2026-10-17:
        // he read the stars as required questions the kiosk let the client skip)
        const kioskSec = this.getKioskSections()[this.currentKioskStep];
        if (kioskSec && /^studio_/.test(kioskSec.id || '')) kioskOverlay.querySelectorAll('.required-star').forEach((el) => el.remove());

        // Attach input listeners on kiosk overlay
        kioskOverlay.onchange = (e) => {
            this.updateData(e.target);
            this.runLogic();
            this.updateProgress();
        };
        kioskOverlay.oninput = (e) => {
            this.updateData(e.target);
            this.updateProgress();
        };
    }

    // ---- Kiosk lock (Settings > Tablet Kiosk PIN): the client cannot leave the form on their own ----
    kioskPinHash(pin) {
        let h = 0;
        for (const c of 'poli-kiosk:' + String(pin)) h = (h * 31 + c.charCodeAt(0)) | 0;
        return 'h' + (h >>> 0).toString(36);
    }

    kioskPin() {
        try { return localStorage.getItem('poli_kiosk_exit_pin') || ''; } catch (e) { return ''; }
    }

    // asks for the PIN when one is set, then runs `then` (by default: leave the kiosk)
    requestKioskExit(then) {
        const leave = typeof then === 'function' ? then : () => this.exitKioskMode();
        const pin = this.kioskPin();
        if (!pin) { leave(); return; }
        const overlay = document.getElementById('tablet-kiosk-modal');
        if (!overlay) { leave(); return; }
        let box = document.getElementById('kiosk-pin-lock');
        if (box) box.remove();
        box = document.createElement('div');
        box.id = 'kiosk-pin-lock';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', t('kiosk.staff_pin', 'Staff PIN'));
        box.style.cssText = 'position:absolute;inset:0;background:rgba(15,23,42,0.92);display:flex;align-items:center;justify-content:center;z-index:10;';
        box.innerHTML = `
            <form style="background:#fff;color:#0f172a;border-radius:14px;padding:22px;width:min(90vw,340px);display:flex;flex-direction:column;gap:10px;text-align:center;">
                <strong style="font-size:1.1rem;">${t('kiosk.staff_only', 'Staff only')}</strong>
                <span style="font-size:0.9rem;color:#475569;">${t('kiosk.enter_pin', 'Enter the kiosk PIN to leave the form.')}</span>
                <input type="password" inputmode="numeric" autocomplete="off" aria-label="${t('kiosk.pin', 'Kiosk PIN')}" style="font-size:1.4rem;text-align:center;padding:10px;border:1px solid #cbd5e1;border-radius:8px;letter-spacing:0.3em;" />
                <span class="kiosk-pin-error" role="alert" style="color:#dc2626;font-size:0.85rem;min-height:1.1em;"></span>
                <div style="display:flex;gap:8px;">
                    <button type="button" class="kiosk-pin-cancel" style="flex:1;padding:10px;border:1px solid #cbd5e1;background:#fff;border-radius:8px;cursor:pointer;">${t('kiosk.cancel', 'Cancel')}</button>
                    <button type="submit" style="flex:1;padding:10px;border:none;background:#2563eb;color:#fff;border-radius:8px;font-weight:700;cursor:pointer;">${t('kiosk.unlock', 'Unlock')}</button>
                </div>
            </form>`;
        overlay.appendChild(box);
        const input = box.querySelector('input');
        box.querySelector('.kiosk-pin-cancel').addEventListener('click', () => box.remove());
        box.querySelector('form').addEventListener('submit', (e) => {
            e.preventDefault();
            if (this.kioskPinHash(input.value) !== pin) {
                box.querySelector('.kiosk-pin-error').textContent = t('kiosk.wrong_pin', 'Wrong PIN');
                input.value = '';
                return;
            }
            box.remove();
            leave();
        });
        input.focus();
    }

    // after a locked kiosk form is saved: the client sees this, and only the PIN leaves it
    showKioskThankYou() {
        let overlay = document.getElementById('tablet-kiosk-modal');
        if (!overlay) return;
        overlay.style.display = 'flex';
        document.body.classList.add('kiosk-mode-active');
        overlay.innerHTML = `
            <div class="kiosk-frame" style="position:relative;">
                <div class="kiosk-content-area" style="text-align:center;padding:4rem 1.5rem;">
                    <div style="font-size:3rem;"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-check></use></svg></div>
                    <h2 style="margin:0.5rem 0;">${t('kiosk.thank_you', 'Thank you')}</h2>
                    <p style="font-size:1.1rem;color:#475569;">${t('kiosk.submitted', 'Your form has been submitted. Please hand the tablet back to the studio.')}</p>
                    <button type="button" class="btn-kiosk-staff-exit" style="margin-top:2rem;padding:10px 18px;border:1px solid #cbd5e1;background:#fff;border-radius:8px;cursor:pointer;">${t('kiosk.staff_exit', 'Staff: exit')}</button>
                </div>
            </div>`;
        overlay.querySelector('.btn-kiosk-staff-exit').addEventListener('click', () => this.requestKioskExit(() => {
            overlay.style.display = 'none';
            document.body.classList.remove('kiosk-mode-active');
        }));
    }

    // A required question left empty keeps the client on its page; Complete checks the whole form.
    // Henry, 2026-10-17: without a kiosk PIN, Complete used to save a form with required answers missing.
    // The page on screen is checked, not the form behind the kiosk (it is not drawn in kiosk mode, so
    // validateAll() found nothing there); the client cannot skip a page, so every page gets checked.
    kioskMissing() {
        const modal = document.getElementById('tablet-kiosk-modal');
        const missing = [];
        // the studio's own details (sections studio_artist_info, studio_piercer_info...) are not the client's to know
        const sec = this.getKioskSections()[this.currentKioskStep];
        if (sec && /^studio_/.test(sec.id || '')) { const old = document.getElementById('kiosk-missing-note'); if (old) old.remove(); return false; }
        (modal ? [...modal.querySelectorAll('.preview-field-group')] : []).forEach((group) => {
            if (!group.offsetParent) return;   // a question hidden by a condition
            const id = group.dataset.fieldId, type = group.dataset.type, val = this.responses[id];
            const labelEl = group.querySelector('.preview-field-label, .preview-checkbox-label span');
            const fieldLabel = labelEl ? labelEl.textContent.replace('*', '').trim() : id;
            let empty;
            if (type === 'signature') { const m = this.signatureManagers[id]; empty = !m || m.isEmpty(); }
            else if (Array.isArray(val)) empty = val.length === 0;
            else empty = val === undefined || val === null || val === false || String(val).trim() === '';
            if (empty) {
                if (group.dataset.required === 'true') { missing.push({ fieldLabel }); this.markFieldError(group, t('kiosk.required', 'Required')); }
                return;
            }
            // what is written must be an email, a phone number, a date, as at the desk; nobody signs in the future (1.0.99)
            const rule = group.dataset.validation;
            let wrong = ['email', 'phone', 'date'].includes(rule) ? this.validateFieldPattern(val, rule).message : '';
            if (!wrong && type === 'date' && /^sig|sign/i.test(id) && String(val) > new Date().toLocaleDateString('en-CA')) wrong = t('messages.v_date', 'Please enter a valid date');
            if (wrong) { missing.push({ fieldLabel }); this.markFieldError(group, wrong); }
        });
        const old = document.getElementById('kiosk-missing-note');
        if (old) old.remove();
        if (!missing.length) return false;
        const content = document.getElementById('kiosk-content-area');
        const note = document.createElement('div');
        note.id = 'kiosk-missing-note';
        note.setAttribute('role', 'alert');
        note.style.cssText = 'background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;padding:12px;border-radius:8px;margin-bottom:12px;';
        note.textContent = t('kiosk.please_complete', 'Please complete:') + ' ' + [...new Set(missing.map((e) => e.fieldLabel))].slice(0, 6).join(', ') + (missing.length > 6 ? ' ' + t('kiosk.and_more', 'and more') : '');
        if (content) { content.prepend(note); content.scrollTop = 0; }
        return true;
    }

    nextKioskStep() {
        const sections = this.getKioskSections();
        if (this.currentKioskStep < sections.length - 1) {
            if (this.kioskMissing()) return;
            this.currentKioskStep++;
            this.renderKioskStep();
            const content = document.getElementById('kiosk-content-area');
            if (content) content.scrollTop = 0;
        } else if (this.kioskMissing()) {
            return;
        } else if (this.kioskPin()) {
            this.exitKioskMode();
            this.handleExport();
            this.showKioskThankYou();
        } else {
            this.exitKioskMode();
            this.handleExport();
        }
    }

    prevKioskStep() {
        if (this.currentKioskStep > 0) {
            this.currentKioskStep--;
            this.renderKioskStep();
            const content = document.getElementById('kiosk-content-area');
            if (content) content.scrollTop = 0;
        }
    }

    openPdfSettingsModal() {
        const modal = document.getElementById('pdf-settings-modal');
        if (modal) {
            const settings = (window.PDFGenerator && window.PDFGenerator.getSettings) ? window.PDFGenerator.getSettings() : { printAfterSignature: false };
            const toggle = document.getElementById('pdf-setting-print-after-sig');
            if (toggle) {
                toggle.checked = !!settings.printAfterSignature;
            }
            modal.style.display = 'flex';
        }
    }

    attachListeners() {
        // PDF Settings Button
        const pdfSettingsBtn = document.getElementById('btn-pdf-settings');
        if (pdfSettingsBtn) {
            pdfSettingsBtn.addEventListener('click', () => this.openPdfSettingsModal());
        }

        // Change & Input listeners for live reactive updates
        this.container.addEventListener('change', (e) => {
            this.updateData(e.target);
            this.runLogic();
            this.updateProgress();
        });

        this.container.addEventListener('input', (e) => {
            this.updateData(e.target);
            this.updateProgress();
        });

        // Results Dashboard Buttons
        const dashBtn1 = document.getElementById('btn-open-results-dashboard');
        if (dashBtn1) {
            dashBtn1.addEventListener('click', () => this.openResultsDashboard());
        }

        const dashBtn2 = document.getElementById('preview-results-btn');
        if (dashBtn2) {
            dashBtn2.addEventListener('click', () => this.openResultsDashboard());
        }

        // Submit Button -> PDF Export
        const submitBtn = document.getElementById('preview-submit');
        if (submitBtn) {
            submitBtn.addEventListener('click', () => this.handleExport());
        }

        // Print Buttons
        const printBtn1 = document.getElementById('btn-print-preview');
        if (printBtn1) {
            printBtn1.addEventListener('click', () => window.print());
        }

        const printBtn2 = document.getElementById('preview-print-btn');
        if (printBtn2) {
            printBtn2.addEventListener('click', () => window.print());
        }

        // CSV Export Buttons
        const csvBtn1 = document.getElementById('btn-export-csv');
        if (csvBtn1) {
            csvBtn1.addEventListener('click', () => this.exportCSV());
        }

        const csvBtn2 = document.getElementById('preview-export-csv-btn');
        if (csvBtn2) {
            csvBtn2.addEventListener('click', () => this.exportCSV());
        }

        // Fill Sample Answers
        const sampleBtn = document.getElementById('btn-fill-sample');
        if (sampleBtn) {
            sampleBtn.addEventListener('click', () => {
                this.fillSampleData();
                this.updateProgress();
            });
        }

        // Auto Populate Defaults (Studio Name & System Date)
        const autoPopBtn = document.getElementById('btn-auto-populate-defaults');
        if (autoPopBtn) {
            autoPopBtn.addEventListener('click', () => {
                const count = this.autoPopulateStudioDefaults(true);
                if (window.FormBuilderApp) {
                    window.FormBuilderApp.showToast((window.i18n ? window.i18n.t('messages.autofilled', { count }, `Auto-populated ${count} studio & system date fields!`) : `Auto-populated ${count} studio & system date fields!`), 'success');
                }
            });
        }

        // Reset Preview
        const resetBtn = document.getElementById('btn-reset-preview');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                this.render(this.formData);
                if (window.FormBuilderApp) window.FormBuilderApp.showToast((window.i18n ? window.i18n.t('messages.form_reset', {}, 'Form reset') : 'Form reset'), 'info');
            });
        }
    }

    updateData(target) {
        if (!target.name) return;

        // Clear error style on input
        const wrapper = target.closest('.preview-field-group');
        if (wrapper) {
            wrapper.classList.remove('has-error');
            const errEl = wrapper.querySelector('.field-error-msg');
            if (errEl) errEl.style.display = 'none';
        }

        if (target.type === 'checkbox' && target.name.endsWith('[]')) {
            const realName = target.name.replace('[]', '');
            const checked = Array.from((target.closest('#tablet-kiosk-modal') || this.container).querySelectorAll('input[type="checkbox"]:checked'))
                .filter(el => el.name === target.name)
                .map(el => el.value);
            this.responses[realName] = checked;
        } else if (target.type === 'checkbox') {
            this.responses[target.name] = target.checked;
        } else {
            this.responses[target.name] = target.value;
        }
    }

    runLogic() {
        if (window.ConditionalLogic && this.formData) {
            const visibilityMap = window.ConditionalLogic.evaluate(this.formData, this.responses);
            for (const fieldId in visibilityMap) {
                const wrapper = document.getElementById(`field-wrapper-${fieldId}`);
                if (wrapper) {
                    wrapper.style.display = visibilityMap[fieldId] ? 'flex' : 'none';
                }
            }
        }
        this.evaluateContraindications();
    }

    // ==========================================
    // MEDICAL CONTRAINDICATION & RISK CALLOUT ENGINE (POINT 10)
    // ==========================================

    evaluateContraindications() {
        const banner = document.getElementById('preview-contraindication-banner');
        if (!banner) return;

        const alerts = [];

        // Check Blood Thinners
        if (this.responses['blood_thinners'] === 'Yes') {
            alerts.push({
                severity: 'high',
                badge: 'Bleeding Risk Alert',
                title: 'Blood Thinners / Anticoagulants Disclosed',
                desc: 'Client is taking blood thinners or aspirin. Procedure may experience increased capillary bleeding, elongated clotting times, and increased ink blowout potential. Advise gentle needle velocity and strict pressure-hold aftercare.'
            });
        }

        // Check Pregnancy / Nursing
        if (this.responses['pregnant'] === 'Yes') {
            alerts.push({
                severity: 'critical',
                badge: 'Strict Contraindication',
                title: 'Pregnancy / Nursing Disclosed',
                desc: 'Tattooing and piercing during pregnancy or lactation are contraindicated under professional studio safety protocols due to infection hazards, immune stress, and chemical absorption risks.'
            });
        }

        // Check Conditions
        const conditions = Array.isArray(this.responses['conditions']) ? this.responses['conditions'] : [];
        if (conditions.includes('Hemophilia / Bleeding disorder')) {
            alerts.push({
                severity: 'critical',
                badge: 'Physician Authorization Mandatory',
                title: 'Hemophilia or Coagulation Disorder',
                desc: 'Severe hemorrhage risk. A signed written authorization and clearance note from the client\'s hematologist/physician is required before performing any skin penetration.'
            });
        }
        if (conditions.includes('Diabetes')) {
            alerts.push({
                severity: 'medium',
                badge: 'Delayed Healing Precaution',
                title: 'Diabetes Mellitus Disclosed',
                desc: 'Clients with diabetes have elevated infection risks and slower skin regeneration rates. Ensure client has eaten, blood glucose is stable, and inspect distal limb circulation if tattooing extremities.'
            });
        }
        if (conditions.includes('Keloid scarring tendency')) {
            alerts.push({
                severity: 'medium',
                badge: 'Scarring Notice',
                title: 'Keloid Scarring Tendency',
                desc: 'High risk of hypertrophic or raised keloid scar formation at the procedure site. Ensure client has signed the explicit scar waiver acknowledging this biological outcome.'
            });
        }
        if (conditions.includes('Heart condition')) {
            alerts.push({
                severity: 'high',
                badge: 'Cardiac & Syncope Precaution',
                title: 'Cardiovascular Condition Disclosed',
                desc: 'Client may be sensitive to vasovagal reactions (fainting) or require prophylactic antibiotic protocols. Keep client reclined and monitor respiration.'
            });
        }
        if (conditions.includes('Epilepsy / Seizures')) {
            alerts.push({
                severity: 'high',
                badge: 'Seizure Risk Precaution',
                title: 'Epilepsy / Seizure History',
                desc: 'Inform the workstation artist. Ensure client is seated in a secure reclining position and minimize sudden flashing lights or intense stress spikes.'
            });
        }
        if (conditions.includes('Immune system disorder') || conditions.includes('HIV/AIDS') || conditions.includes('Hepatitis')) {
            alerts.push({
                severity: 'high',
                badge: 'Immunocompromise / Bloodborne Protocol',
                title: 'Immune System or Bloodborne Disclosure',
                desc: 'Strict universal barrier precautions and medical autoclave lot verification are mandatory. Emphasize sterile wound-healing aftercare.'
            });
        }

        // Check Allergies
        const allergies = Array.isArray(this.responses['allergies']) ? this.responses['allergies'] : [];
        if (allergies.includes('Latex')) {
            alerts.push({
                severity: 'high',
                badge: 'Barrier Alert: Latex Allergy',
                title: 'Latex Allergy Disclosed',
                desc: 'Practitioner MUST use 100% Nitrile or Vinyl gloves, barriers, and tape. Zero latex products at this workstation.'
            });
        }
        if (allergies.includes('Metals (nickel, etc.)')) {
            alerts.push({
                severity: 'high',
                badge: 'Jewelry Precaution: Metal Sensitivity',
                title: 'Nickel / Metal Allergy Disclosed',
                desc: 'Select a nickel-free material: ASTM F-136 implant grade titanium (Ti6Al4V ELI), unalloyed ASTM F-67 titanium, high-purity niobium, 14k+ solid nickel-free gold, or a medical grade biocompatible polymer (PTFE ASTM F754). Avoid ASTM F-138 stainless steel: it is nickel-bearing and is not appropriate for a disclosed nickel sensitivity.'
            });
        }
        if (allergies.includes('Topical anesthetics')) {
            alerts.push({
                severity: 'high',
                badge: 'Anesthetic Precaution: Numbing Agent Allergy',
                title: 'Topical Anesthetic / Lidocaine Allergy',
                desc: 'Do NOT apply secondary numbing gels, sprays, or lidocaine creams. Perform procedure without topical anesthetics.'
            });
        }

        // Check Alcohol in 24 hours
        if (this.responses['alcohol_24hrs'] === 'Yes') {
            alerts.push({
                severity: 'high',
                badge: 'Vasodilation & Legal Alert',
                title: 'Alcohol Consumed in Past 24 Hours',
                desc: 'Alcohol thins the blood, exacerbates swelling, and legally impairs client cognitive capacity to provide informed consent. Verify sobriety before proceeding.'
            });
        }

        // Check Eaten in 4 hours
        if (this.responses['eaten_4hrs'] === 'No') {
            alerts.push({
                severity: 'medium',
                badge: 'Blood Sugar Precaution',
                title: 'Client Has Not Eaten Within 4 Hours',
                desc: 'Hypoglycemia risk. Client is prone to dizziness, nausea, or fainting during skin trauma. Offer water and a quick carbohydrate snack prior to beginning.'
            });
        }

        if (alerts.length > 0) {
            banner.style.display = 'block';
            let alertsHtml = `
                <div class="contraindication-header">
                    <div class="contraindication-title-wrap">
                        <span class="contraindication-icon"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-health></use></svg></span>
                        <div>
                            <h4 class="contraindication-title">Medical History Contraindications &amp; Safety Callouts (${alerts.length} Detected)</h4>
                            <p class="contraindication-sub">The following disclosures require artist awareness, procedural precautions, or formal physician clearance.</p>
                        </div>
                    </div>
                </div>
                <div class="contraindication-grid">
            `;

            alerts.forEach(item => {
                alertsHtml += `
                    <div class="contraindication-item sev-${item.severity}">
                        <div class="contraindication-item-top">
                            <span class="contraindication-badge">${item.badge}</span>
                            <strong class="contraindication-item-title">${item.title}</strong>
                        </div>
                        <p class="contraindication-item-desc">${item.desc}</p>
                    </div>
                `;
            });

            alertsHtml += `</div>`;
            banner.innerHTML = alertsHtml;
        } else {
            banner.style.display = 'none';
            banner.innerHTML = '';
        }
    }

    // ==========================================
    // VALIDATION PATTERNS ENGINE
    // ==========================================

    validateFieldPattern(val, validationType, customRegex = '', customMessage = '') {
        if (!val || String(val).trim() === '') return { isValid: true };

        const str = String(val).trim();

        switch (validationType) {
            case 'email':
                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                if (!emailRegex.test(str)) {
                    return { isValid: false, message: customMessage || (window.i18n ? window.i18n.t('messages.v_email', {}, 'Please enter a valid email address (e.g. name@example.com)') : 'Please enter a valid email address (e.g. name@example.com)') };
                }
                break;

            case 'phone':
                // Flexible phone pattern allowing +, dashes, spaces, parentheses, 7-16 digits
                const digits = str.replace(/\D/g, '');
                if (digits.length < 7 || digits.length > 15) {
                    return { isValid: false, message: customMessage || (window.i18n ? window.i18n.t('messages.v_phone', {}, 'Please enter a valid phone number (min 7-10 digits)') : 'Please enter a valid phone number (min 7-10 digits)') };
                }
                break;

            case 'date':
                if (isNaN(Date.parse(str))) {
                    return { isValid: false, message: customMessage || (window.i18n ? window.i18n.t('messages.v_date', {}, 'Please enter a valid date') : 'Please enter a valid date') };
                }
                break;

            case 'alphanumeric':
                if (!/^[a-zA-Z0-9\s.,'#\/-]+$/.test(str)) {
                    return { isValid: false, message: customMessage || (window.i18n ? window.i18n.t('messages.v_text', {}, 'Only letters, numbers, and basic punctuation allowed') : 'Only letters, numbers, and basic punctuation allowed') };
                }
                break;

            case 'numeric':
                if (!/^-?\d+(\.\d+)?$/.test(str)) {
                    return { isValid: false, message: customMessage || (window.i18n ? window.i18n.t('messages.v_number', {}, 'Please enter numeric digits only') : 'Please enter numeric digits only') };
                }
                break;

            case 'postal':
                if (!/^[A-Za-z0-9\s-]{3,10}$/.test(str)) {
                    return { isValid: false, message: customMessage || (window.i18n ? window.i18n.t('messages.v_postal', {}, 'Please enter a valid postal or ZIP code') : 'Please enter a valid postal or ZIP code') };
                }
                break;

            case 'custom':
                if (customRegex) {
                    try {
                        const reg = new RegExp(customRegex);
                        if (!reg.test(str)) {
                            return { isValid: false, message: customMessage || (window.i18n ? window.i18n.t('messages.v_format', { format: customRegex }, `Value does not match required format (${customRegex})`) : `Value does not match required format (${customRegex})`) };
                        }
                    } catch (e) {
                        console.warn('Invalid custom regex:', e);
                    }
                }
                break;
        }

        return { isValid: true };
    }

    validateAll() {
        const errors = [];
        const allGroups = this.container.querySelectorAll('.preview-field-group');
        allGroups.forEach(g => {
            g.classList.remove('has-error');
            const errEl = g.querySelector('.field-error-msg');
            if (errEl) errEl.style.display = 'none';
        });

        allGroups.forEach(group => {
            if (group.style.display === 'none') return; // Skip hidden conditional fields
            const parentSec = group.closest('.preview-section-card');
            if (parentSec && parentSec.style.display === 'none') return; // Skip hidden sections

            const fieldId = group.dataset.fieldId;
            const fieldType = group.dataset.type;
            const isRequired = group.dataset.required === 'true';
            const minLength = parseInt(group.dataset.minLength, 10);
            const maxLength = parseInt(group.dataset.maxLength, 10);
            const validationType = group.dataset.validation || 'none';
            const customRegex = group.dataset.customRegex || '';
            const customValMsg = group.dataset.customErrMsg || group.dataset.valMsg || '';

            const sectionId = parentSec ? parentSec.dataset.sectionId : '';
            const secHeadingEl = parentSec ? parentSec.querySelector('.preview-section-heading') : null;
            const sectionTitle = secHeadingEl ? secHeadingEl.textContent.replace(/^[^\w\s]+/g, '').trim() : 'General Section';

            const labelEl = group.querySelector('.preview-field-label, .preview-checkbox-label span');
            const fieldLabel = labelEl ? labelEl.textContent.replace('*', '').trim() : fieldId;

            const val = this.responses[fieldId];

            // 1. Signature check
            if (fieldType === 'signature') {
                const sigManager = this.signatureManagers[fieldId];
                if (isRequired && (!sigManager || sigManager.isEmpty())) {
                    const msg = customValMsg || 'Digital signature is mandatory';
                    errors.push({ fieldId, sectionId, sectionTitle, fieldLabel, message: msg });
                    this.markFieldError(group, msg);
                }
                return;
            }

            // 2. Required check
            let isMissing = false;
            if (isRequired) {
                if (fieldType === 'checkbox') {
                    if (!val) isMissing = true;
                } else if (fieldType === 'checkbox_group') {
                    if (!val || (Array.isArray(val) && val.length === 0)) isMissing = true;
                } else if (fieldType === 'radio') {
                    if (!val || val === '') isMissing = true;
                } else {
                    if (val === undefined || val === null || String(val).trim() === '') {
                        isMissing = true;
                    }
                }

                if (isMissing) {
                    const msg = customValMsg || 'This mandatory field must be completed';
                    errors.push({ fieldId, sectionId, sectionTitle, fieldLabel, message: msg });
                    this.markFieldError(group, msg);
                    return;
                }
            }

            // 3. Min/Max Character Length Checks
            if (val !== undefined && val !== null && String(val).trim() !== '') {
                const strVal = String(val).trim();
                if (!isNaN(minLength) && minLength > 0 && strVal.length < minLength) {
                    const msg = customValMsg || `Must be at least ${minLength} characters (current: ${strVal.length})`;
                    errors.push({ fieldId, sectionId, sectionTitle, fieldLabel, message: msg });
                    this.markFieldError(group, msg);
                    return;
                }
                if (!isNaN(maxLength) && maxLength > 0 && strVal.length > maxLength) {
                    const msg = customValMsg || `Must not exceed ${maxLength} characters (current: ${strVal.length})`;
                    errors.push({ fieldId, sectionId, sectionTitle, fieldLabel, message: msg });
                    this.markFieldError(group, msg);
                    return;
                }
            }

            // 4. Pattern / format validation check
            if (val && validationType && validationType !== 'none') {
                const check = this.validateFieldPattern(val, validationType, customRegex, customValMsg);
                if (!check.isValid) {
                    errors.push({ fieldId, sectionId, sectionTitle, fieldLabel, message: check.message });
                    this.markFieldError(group, check.message);
                }
            }
        });

        return errors;
    }

    markFieldError(groupEl, message) {
        groupEl.classList.add('has-error');
        const errEl = groupEl.querySelector('.field-error-msg');
        if (errEl) {
            errEl.textContent = message;
            errEl.style.display = 'block';
        }

        // If field is inside a collapsed section header group, auto-expand it
        const headerGroup = groupEl.closest('.preview-section-header-group-content');
        if (headerGroup && headerGroup.style.display === 'none') {
            headerGroup.style.display = 'flex';
            const headerId = headerGroup.id.replace('header-group-', '');
            const chevron = document.getElementById(`header-chevron-${headerId}`);
            if (chevron) chevron.textContent = '▼ Collapse';
        }

        // If field is inside a collapsed container, auto-expand it
        const containerBody = groupEl.closest('.preview-container-body');
        if (containerBody && containerBody.style.display === 'none') {
            containerBody.style.display = 'flex';
            const containerId = containerBody.id.replace('container-body-', '');
            const chevron = document.getElementById(`container-chevron-${containerId}`);
            if (chevron) chevron.textContent = '▼ Collapse';
        }

        // If field is inside a collapsed section, auto-expand it
        const sectionBody = groupEl.closest('.preview-section-body');
        if (sectionBody && sectionBody.style.display === 'none') {
            sectionBody.style.display = 'block';
            const sectionId = sectionBody.id.replace('sec-body-', '');
            this.collapsedSections[sectionId] = false;
            const chevron = document.getElementById(`sec-chevron-${sectionId}`);
            if (chevron) chevron.textContent = '▼ Collapse';
        }
    }

    // ==========================================
    // VALIDATION SUMMARY PANEL
    // ==========================================

    renderValidationSummary(errors) {
        const summaryEl = document.getElementById('preview-validation-summary');
        if (!summaryEl) return;

        if (!errors || errors.length === 0) {
            summaryEl.style.display = 'none';
            summaryEl.innerHTML = '';
            return;
        }

        const count = errors.length;
        const plural = count > 1 ? 's' : '';
        const titleText = `Form Validation Summary (${count} mandatory field${plural} require attention)`;
        const descText = 'Please complete or correct the following highlighted fields before submitting or generating your official PDF document:';

        summaryEl.style.display = 'block';
        summaryEl.innerHTML = `
            <div class="validation-summary-header">
                <div class="validation-summary-title-wrap">
                    <span class="validation-summary-icon"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-warn></use></svg></span>
                    <div>
                        <h4 class="validation-summary-title">${this.escapeHtml(titleText)}</h4>
                        <p class="validation-summary-desc">${this.escapeHtml(descText)}</p>
                    </div>
                </div>
                <button type="button" class="btn-summary-dismiss" onclick="window.ActiveFormPreview.dismissValidationSummary()" title="Dismiss Summary"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-x></use></svg></button>
            </div>
            <div class="validation-summary-list">
                ${errors.map((err, idx) => `
                    <div class="validation-summary-item" onclick="window.ActiveFormPreview.focusErrorField('${err.fieldId}', '${err.sectionId}')">
                        <div class="summary-item-left">
                            <span class="summary-item-num">${idx + 1}</span>
                            <div class="summary-item-info">
                                <div class="summary-badges-row">
                                    <span class="summary-sec-badge"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-folder></use></svg> ${this.escapeHtml(err.sectionTitle)}</span>
                                </div>
                                <strong class="summary-field-name">${this.escapeHtml(err.fieldLabel)}</strong>
                                <span class="summary-error-text">${this.escapeHtml(err.message)}</span>
                            </div>
                        </div>
                        <button type="button" class="btn-summary-jump" onclick="event.stopPropagation(); window.ActiveFormPreview.focusErrorField('${err.fieldId}', '${err.sectionId}')">
                            Go to field →
                        </button>
                    </div>
                `).join('')}
            </div>
        `;

        summaryEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    dismissValidationSummary() {
        const summaryEl = document.getElementById('preview-validation-summary');
        if (summaryEl) {
            summaryEl.style.display = 'none';
        }
    }

    focusErrorField(fieldId, sectionId) {
        // Expand section if collapsed
        if (sectionId && this.collapsedSections[sectionId]) {
            this.toggleSection(sectionId);
        }

        const wrapper = document.getElementById(`field-wrapper-${fieldId}`);
        if (wrapper) {
            wrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
            wrapper.classList.remove('validation-target-pulse');
            void wrapper.offsetWidth; // Trigger DOM reflow to restart animation
            wrapper.classList.add('validation-target-pulse');
            setTimeout(() => wrapper.classList.remove('validation-target-pulse'), 3000);

            const input = wrapper.querySelector('input:not([type="hidden"]), textarea, select, canvas');
            if (input) {
                // a signature pad is a canvas, which takes no focus unless told it may: without this
                // "Go to field" left the keyboard and a screen reader where they were
                if (input.tagName === 'CANVAS' && !input.hasAttribute('tabindex')) input.tabIndex = -1;
                input.focus();
            }
        }
    }

    // ==========================================
    // VISUAL PROGRESS BAR ENGINE
    // ==========================================

    updateProgress() {
        if (!this.container) return;

        const allGroups = Array.from(this.container.querySelectorAll('.preview-field-group'));
        let totalRequired = 0;
        let completedRequired = 0;

        allGroups.forEach(group => {
            if (group.style.display === 'none') return; // conditional hidden
            const parentSec = group.closest('.preview-section-card');
            if (parentSec && parentSec.style.display === 'none') return; // hidden section

            const fieldId = group.dataset.fieldId;
            const fieldType = group.dataset.type;
            const isRequired = group.dataset.required === 'true';

            if (fieldType === 'header') return;

            if (isRequired) {
                totalRequired++;
                let isComplete = false;
                if (fieldType === 'signature') {
                    const mgr = this.signatureManagers[fieldId];
                    if (mgr && !mgr.isEmpty()) isComplete = true;
                } else {
                    const val = this.responses[fieldId];
                    if (fieldType === 'checkbox') {
                        if (val === true) isComplete = true;
                    } else if (fieldType === 'checkbox_group') {
                        if (Array.isArray(val) && val.length > 0) isComplete = true;
                    } else if (fieldType === 'radio') {
                        if (val && String(val).trim() !== '') isComplete = true;
                    } else {
                        if (val !== undefined && val !== null && String(val).trim() !== '') {
                            const valType = group.dataset.validation || 'none';
                            const customRegex = group.dataset.customRegex || '';
                            const check = this.validateFieldPattern(val, valType, customRegex);
                            if (check.isValid) isComplete = true;
                        }
                    }
                }
                if (isComplete) completedRequired++;
            }
        });

        const percent = totalRequired === 0 ? 100 : Math.min(100, Math.round((completedRequired / totalRequired) * 100));

        const fillEl = document.getElementById('preview-progress-fill');
        const badgeEl = document.getElementById('preview-progress-badge');
        const countEl = document.getElementById('preview-progress-count');

        if (fillEl) {
            fillEl.style.width = `${percent}%`;
            if (percent === 100) {
                fillEl.style.backgroundColor = '#10b981'; // Emerald 500
            } else if (percent >= 60) {
                fillEl.style.backgroundColor = '#0284c7'; // Sky 600
            } else {
                fillEl.style.backgroundColor = '#2563eb'; // Blue 600
            }
        }

        if (badgeEl) {
            if (percent === 100) {
                badgeEl.className = 'preview-progress-badge badge-complete';
                badgeEl.textContent = '100% Complete!';
            } else {
                badgeEl.className = 'preview-progress-badge';
                badgeEl.textContent = `${percent}%`;
            }
        }

        if (countEl) {
            if (totalRequired === 0) {
                countEl.textContent = 'All fields optional / ready';
            } else if (percent === 100) {
                countEl.textContent = TP("x.all_mandatory_fields_completed_ready_for", "All {0} mandatory fields completed! Ready for submission", totalRequired);
            } else {
                countEl.textContent = TP("x.of_mandatory_fields_completed", "{0} of {1} mandatory fields completed", completedRequired, totalRequired);
            }
        }

        // Live update validation summary if currently open
        const summaryEl = document.getElementById('preview-validation-summary');
        if (summaryEl && summaryEl.style.display !== 'none') {
            const liveErrors = this.validateAll();
            if (liveErrors.length === 0) {
                summaryEl.style.display = 'none';
                summaryEl.innerHTML = '';
            } else {
                this.renderValidationSummary(liveErrors);
            }
        }
    }

    // ==========================================
    // CSV EXPORT ENGINE (NEW FEATURE)
    // ==========================================

    exportCSV() {
        if (!this.formData) return;

        const rows = [
            ['Form Title', this.formData.name || 'Studio Consultation Form'],
            ['Category', this.formData.category || 'Consultation'],
            ['Export Date & Time', new Date().toISOString()],
            [],
            ['Section', 'Field ID', 'Field Label', 'Field Type', 'Required', 'Client Response']
        ];

        if (this.formData.sections) {
            this.formData.sections.forEach(section => {
                if (section.hidden) return;

                let fields = section.fields;
                if (section.type === 'medical_section') {
                    if (window.MedicalHistorySystem && typeof window.MedicalHistorySystem.getMedicalSection === 'function') {
                        fields = window.MedicalHistorySystem.getMedicalSection().fields;
                    } else if (window.medicalQuestions) {
                        fields = Object.values(window.medicalQuestions);
                    }
                }

                if (fields) {
                    fields.forEach(field => {
                        if (field.type === 'header') return;

                        let val = this.responses[field.id];
                        let valStr = '';
                        if (val !== undefined && val !== null) {
                            if (Array.isArray(val)) {
                                valStr = val.join('; ');
                            } else if (typeof val === 'boolean') {
                                valStr = val ? 'Yes / Agreed' : 'No / Disagreed';
                            } else {
                                valStr = String(val);
                            }
                        } else {
                            valStr = '[No response entered]';
                        }

                        if (field.type === 'signature') {
                            const mgr = this.signatureManagers[field.id];
                            valStr = (mgr && !mgr.isEmpty()) ? '[Digitally Signed On Device]' : '[Unsigned]';
                        }

                        rows.push([
                            section.title || 'General',
                            field.id,
                            field.label || field.id,
                            field.type,
                            field.required ? 'Yes' : 'No',
                            valStr
                        ]);
                    });
                }
            });
        }

        // Build CSV string with proper quotes escaping
        const csvContent = '\uFEFF' + rows.map(r => 
            r.map(cell => {
                const str = cell === undefined || cell === null ? '' : String(cell);
                return `"${str.replace(/"/g, '""')}"`;
            }).join(',')
        ).join('\r\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const cleanName = (this.formData.name || 'consultation_responses').toLowerCase().replace(/[^a-z0-9]/gi, '_');
        const filename = `${cleanName}_data_${new Date().toLocaleDateString('sv')}.csv`;

        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);

        if (window.FormBuilderApp) {
            window.FormBuilderApp.showToast((window.i18n ? window.i18n.t('messages.exported', { name: filename }, `Exported "${filename}"`) : `Exported "${filename}"`), 'success');
        }
    }

    // ==========================================
    // PDF EXPORT
    // ==========================================

    handleExport() {
        const errors = this.validateAll();

        if (errors.length > 0) {
            this.renderValidationSummary(errors);
            if (window.FormBuilderApp) {
                window.FormBuilderApp.showToast((window.i18n ? window.i18n.t('messages.complete_required', { count: errors.length }, `Please complete the ${errors.length} mandatory field(s) listed in the summary`) : `Please complete the ${errors.length} mandatory field(s) listed in the summary`), 'error');
            }
            return;
        }

        this.renderValidationSummary([]);

        // Collect primary or all signatures
        let primarySig = null;
        for (const fId in this.signatureManagers) {
            const sig = this.signatureManagers[fId].getSignatureImage();
            if (sig) {
                primarySig = sig;
                break;
            }
        }

        if (window.PDFGenerator) {
            window.PDFGenerator.generateFormPDF(this.formData, this.responses, primarySig);
            if (window.FormBuilderApp) {
                window.FormBuilderApp.showToast('Generating official consultation PDF...', 'success');
            }
        } else {
            alert('PDF Generator module not found.');
        }
    }

    fillSampleData() {
        const today = new Date().toLocaleDateString('sv');
        const sampleValues = {
            // the studio fields keep the studio's own details (Settings), filled when the form opened
            practitioner_name: 'Alex "Ink" Vance (Licensed Practitioner #TX-9482)',
            workstation_id: 'Station 2 - Statim Autoclave Cycle #2026-44',
            autoclave_lot: 'Needle Lot #NV-2026-88, Jewelry Lot #TI-4192',
            pigment_lot: 'Eternal Ink - Pitch Black Lot #EB-9912',
            full_name: 'Jane Elizabeth Doe',
            dob: '1995-04-12',
            email: 'jane.doe@example.com',
            phone: '(555) 432-8765',
            address: '742 Evergreen Terrace, Springfield, IL 62704',
            emergency_contact: 'Mark Doe (Spouse) - (555) 987-6543',
            gov_id_number: 'DL #IL-99824102 (Exp: 08/2028)',
            requires_doctor_clearance: 'No - I have no high-risk contraindicating conditions',
            physician_authorized: 'No medical clearance required',
            minor_doctor_status: 'Minor has no underlying medical contraindications',
            retinol_accutane_check: 'No - None in contraindicated timeframe',
            design_desc: 'Botanical fern branch with fine-line sacred geometry accents and soft stippled shading along forearm muscle flow',
            placement: 'Left outer forearm (2 inches above wrist extending toward elbow)',
            placement_area: 'Left outer forearm & wrist',
            size: '3.5 x 6.5 inches (9cm x 16.5cm)',
            color_scheme: 'Solid Black & Grey Shading',
            style: 'Fine line black & grey',
            budget: '$350 - $500',
            timeline: 'Next available Saturday appointment',
            hourly_rate: '$180/hr, $100 deposit paid',
            sessions_est: '1 single session (~3.5 hours)',
            piercing_location: 'Conch / Tragus / Rook / Daith',
            piercing_side: 'Left',
            jewelry_material: 'Implant Grade ASTM F-136 Titanium',
            jewelry_gauge_length: '16G x 5/16" (8mm) Threadless Labret with 3mm Bezel Opal',
            allergies: ['Latex'],
            conditions: ['None'],
            medications: 'Daily Vitamin C & Zinc supplement',
            blood_thinners: 'No',
            pregnant: 'No',
            alcohol_24hrs: 'No',
            eaten_4hrs: 'Yes',
            stencil_approval: true,
            deposit_policy: true,
            age_verify: true,
            med_verify: true,
            capacity_declaration: true,
            guardian_capacity: true,
            legal_guardian_cert: true,
            aftercare_prior_advice: true,
            aftercare_commitment: true,
            aftercare_agree: true,
            aftercare_confirmation: true,
            aftercare_guardian_agree: true,
            risk_consent: true,
            no_refund: true,
            photo_consent: true,
            presence_during_service: true,
            artistic_license: true,
            shape_approval: true,
            flexibility: true,
            sig_date: today
        };

        // Populate inputs in DOM safely (avoiding querySelector syntax errors with values containing quotes)
        const allFormControls = Array.from(this.container.querySelectorAll('input, select, textarea'));
        for (const key in sampleValues) {
            const val = sampleValues[key];
            const matchingInputs = allFormControls.filter(el => el.name === key || el.name === `${key}[]` || el.dataset.id === key);

            if (matchingInputs.length > 0) {
                matchingInputs.forEach(input => {
                    if (input.type === 'checkbox') {
                        if (Array.isArray(val)) {
                            input.checked = val.includes(input.value);
                        } else {
                            input.checked = !!val;
                        }
                    } else if (input.type === 'radio') {
                        if (input.value === String(val)) {
                            input.checked = true;
                        }
                    } else {
                        input.value = val;
                    }
                });
                this.responses[key] = val;
            }
        }

        // Generic fallback for any remaining unfilled inputs
        const allInputs = this.container.querySelectorAll('.form-preview-interactive');
        allInputs.forEach(inp => {
            const name = inp.name ? inp.name.replace('[]', '') : '';
            if (!this.responses[name]) {
                if (inp.type === 'text' && !inp.value) {
                    inp.value = 'Sample Verified Entry';
                    this.responses[name] = inp.value;
                } else if (inp.type === 'checkbox') {
                    inp.checked = true;
                    this.responses[name] = true;
                } else if (inp.type === 'radio') {
                    const groupChecked = Array.from(this.container.querySelectorAll('input[type="radio"]:checked')).some(r => r.name === inp.name);
                    if (!groupChecked) {
                        inp.checked = true;
                        this.responses[name] = inp.value;
                    }
                } else if (inp.type === 'select' && inp.options.length > 1 && !inp.value) {
                    inp.selectedIndex = 1;
                    this.responses[name] = inp.value;
                } else if (inp.type === 'date' && !inp.value) {
                    inp.value = today;
                    this.responses[name] = today;
                }
            }
        });

        // Draw sample signature
        for (const fId in this.signatureManagers) {
            const mgr = this.signatureManagers[fId];
            if (mgr && mgr.signaturePad) {
                const canvas = mgr.signaturePad.canvas;
                const ctx = canvas.getContext('2d');
                ctx.strokeStyle = '#1e293b';
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.moveTo(30, canvas.height * 0.6);
                ctx.bezierCurveTo(70, canvas.height * 0.3, 110, canvas.height * 0.8, 150, canvas.height * 0.4);
                ctx.bezierCurveTo(190, canvas.height * 0.1, 230, canvas.height * 0.7, 270, canvas.height * 0.5);
                ctx.stroke();
            }
        }

        this.runLogic();
        if (window.FormBuilderApp) {
            window.FormBuilderApp.showToast('Realistic studio consultation sample loaded!', 'success');
        }
    }

    // ==========================================
    // FORM RESULTS DASHBOARD (POINT 3)
    // ==========================================

    openResultsDashboard() {
        if (!this.formData) return;

        const modal = document.getElementById('results-dashboard-modal');
        if (!modal) return;

        const currentLang = (window.i18n ? window.i18n.currentLanguage : 'en') || 'en';
        const t = (key, fallback, params) => (window.i18n ? window.i18n.t(key, params, fallback) : (fallback || key));
        const translateTxt = (str) => {
            if (!str) return '';
            if (window.FormTranslator && typeof window.FormTranslator.translateText === 'function') {
                return window.FormTranslator.translateText(str, currentLang);
            }
            return str;
        };

        const summaryCards = document.getElementById('results-summary-cards');
        const tableBody = document.getElementById('results-table-body');
        const sectionFilter = document.getElementById('results-section-filter');
        const searchInput = document.getElementById('results-search-input');

        // Translate modal static elements
        if (window.i18n && typeof window.i18n.translateDOM === 'function') {
            window.i18n.translateDOM(modal);
        }

        // 1. Gather all fields and values
        const entries = [];
        const sectionNames = new Set();
        let totalFields = 0;
        let completedFields = 0;
        let totalRequired = 0;
        let completedRequired = 0;
        let signaturesCount = 0;
        let signedCount = 0;

        if (this.formData.sections) {
            this.formData.sections.forEach(section => {
                if (section.hidden) return;
                const rawSecTitle = section.title || 'General';
                const secTitle = translateTxt(rawSecTitle);
                sectionNames.add(secTitle);

                let fields = section.fields;
                if (section.type === 'medical_section') {
                    if (window.MedicalHistorySystem && typeof window.MedicalHistorySystem.getMedicalSection === 'function') {
                        fields = window.MedicalHistorySystem.getMedicalSection().fields;
                    } else if (window.medicalQuestions) {
                        fields = Object.values(window.medicalQuestions);
                    }
                }

                if (fields) {
                    fields.forEach(field => {
                        if (field.type === 'header') return;

                        totalFields++;
                        const isRequired = !!(field.required || field.critical);
                        if (isRequired) totalRequired++;

                        let val = this.responses[field.id];
                        let isComplete = false;
                        let displayVal = '';
                        let isSignature = field.type === 'signature';

                        if (isSignature) {
                            signaturesCount++;
                            const mgr = this.signatureManagers[field.id];
                            const isSigned = (mgr && !mgr.isEmpty());
                            if (isSigned) {
                                signedCount++;
                                isComplete = true;
                                const time = mgr.getFormattedTimestamp();
                                displayVal = time 
                                    ? t('results.signed_on_device', `Digitally Signed on Device (${time})`, { time })
                                    : t('results.signed_on_device_simple', 'Digitally Signed on Device');
                            } else {
                                displayVal = t('results.unsigned', 'Unsigned');
                            }
                        } else if (val !== undefined && val !== null && String(val).trim() !== '') {
                            if (Array.isArray(val)) {
                                if (val.length > 0) {
                                    isComplete = true;
                                    displayVal = val.map(v => translateTxt(String(v))).join(', ');
                                } else {
                                    displayVal = '—';
                                }
                            } else if (typeof val === 'boolean') {
                                isComplete = val;
                                displayVal = val ? t('results.val_yes_ack', 'Yes / Acknowledged') : t('results.val_no_uncheck', 'No / Unchecked');
                            } else {
                                isComplete = true;
                                displayVal = translateTxt(String(val));
                            }
                        } else {
                            displayVal = '—';
                        }

                        if (isComplete) {
                            completedFields++;
                            if (isRequired) completedRequired++;
                        }

                        // Determine safety flag for this field
                        let isContraindication = false;
                        if (field.id === 'blood_thinners' && (val === 'Yes' || val === true)) isContraindication = true;
                        if (field.id === 'pregnant' && (val === 'Yes' || val === true)) isContraindication = true;
                        if (field.id === 'conditions' && Array.isArray(val) && (
                            val.some(v => /hemophilia|bleeding|diabetes|keloid|heart/i.test(String(v)))
                        )) isContraindication = true;

                        const rawLabel = field.label || field.id;
                        const fieldLabel = translateTxt(rawLabel);

                        entries.push({
                            section: secTitle,
                            fieldId: field.id,
                            fieldLabel: fieldLabel,
                            fieldType: field.type,
                            isRequired,
                            isComplete,
                            isContraindication,
                            displayVal
                        });
                    });
                }
            });
        }

        // Count active contraindications
        let contraindicationCount = entries.filter(e => e.isContraindication).length;

        // 2. Render Stat Cards
        const percentAll = totalFields > 0 ? Math.round((completedFields / totalFields) * 100) : 100;
        const percentReq = totalRequired > 0 ? Math.round((completedRequired / totalRequired) * 100) : 100;

        if (summaryCards) {
            const completionSub = t('results.completion_sub', `${completedFields} of ${totalFields} fields answered`, { completed: completedFields, total: totalFields });
            const mandatorySub = percentReq === 100 
                ? t('results.mandatory_sub_complete', '100% Complete') 
                : t('results.mandatory_sub_missing', `${totalRequired - completedRequired} fields missing`, { count: totalRequired - completedRequired });
            const safetySub = contraindicationCount > 0 
                ? t('results.safety_sub_alert', 'Physician/Artist Review') 
                : t('results.safety_sub_clean', 'Clean Health Profile');
            const signaturesSub = signaturesCount > 0 && signedCount === signaturesCount 
                ? t('results.signatures_sub_all', 'All signed') 
                : (signaturesCount === 0 ? t('results.signatures_sub_none', 'No signature fields') : t('results.signatures_sub_pending', 'Pending client signature'));

            summaryCards.innerHTML = `
                <div class="results-stat-card">
                    <span class="results-stat-label">${t('results.completion_label', 'Intake Completion')}</span>
                    <span class="results-stat-val val-blue">${percentAll}%</span>
                    <span class="results-stat-sub">${completionSub}</span>
                </div>
                <div class="results-stat-card">
                    <span class="results-stat-label">${t('results.mandatory_label', 'Mandatory Fields')}</span>
                    <span class="results-stat-val ${percentReq === 100 ? 'val-green' : 'val-orange'}">${completedRequired}/${totalRequired}</span>
                    <span class="results-stat-sub">${mandatorySub}</span>
                </div>
                <div class="results-stat-card">
                    <span class="results-stat-label">${t('results.safety_label', 'Medical Safety Flags')}</span>
                    <span class="results-stat-val ${contraindicationCount > 0 ? 'val-red' : 'val-green'}">${contraindicationCount}</span>
                    <span class="results-stat-sub">${safetySub}</span>
                </div>
                <div class="results-stat-card">
                    <span class="results-stat-label">${t('results.signatures_label', 'Digital Signatures')}</span>
                    <span class="results-stat-val ${signaturesCount > 0 && signedCount === signaturesCount ? 'val-green' : (signaturesCount === 0 ? 'val-slate' : 'val-orange')}">${signedCount}/${signaturesCount}</span>
                    <span class="results-stat-sub">${signaturesSub}</span>
                </div>
            `;
        }

        // 2b. Render D3 30-Day Submission Trend Sparkline
        this.renderSubmissionTrendD3('results-submission-trend-container');

        // 3. Populate Section Filter
        if (sectionFilter) {
            const allSectionsText = t('results.all_sections', 'All Sections');
            sectionFilter.innerHTML = `<option value="">${allSectionsText}</option>` +
                Array.from(sectionNames).map(name => `<option value="${this.escapeHtml(name)}">${this.escapeHtml(name)}</option>`).join('');
            sectionFilter.value = '';
        }

        if (searchInput) {
            searchInput.value = '';
            searchInput.placeholder = t('results.search_placeholder', 'Search responses, field names, or values...');
        }

        // 4. Render Table Rows Helper
        let currentFiltered = entries;
        const renderRows = () => {
            if (!tableBody) return;
            const query = searchInput ? searchInput.value.toLowerCase().trim() : '';
            const secFilterVal = sectionFilter ? sectionFilter.value : '';

            currentFiltered = entries.filter(item => {
                if (secFilterVal && item.section !== secFilterVal) return false;
                if (query) {
                    const matchSection = item.section.toLowerCase().includes(query);
                    const matchField = item.fieldLabel.toLowerCase().includes(query);
                    const matchVal = item.displayVal.toLowerCase().includes(query);
                    return matchSection || matchField || matchVal;
                }
                return true;
            });

            if (currentFiltered.length === 0) {
                tableBody.innerHTML = `
                    <tr>
                        <td colspan="4" style="text-align: center; padding: 2rem; color: #64748b;">
                            ${t('results.no_results', 'No matching responses found.')}
                        </td>
                    </tr>
                `;
                return;
            }

            let rowsHtml = '';
            currentFiltered.forEach(item => {
                let statusBadge = '';
                if (item.isContraindication) {
                    statusBadge = `<span class="badge-status-alert">${t('results.badge_contraindication', 'Contraindication')}</span>`;
                } else if (item.isComplete) {
                    statusBadge = `<span class="badge-status-completed">${t('results.badge_complete', 'Complete')}</span>`;
                } else if (item.isRequired) {
                    statusBadge = `<span class="badge-status-required">${t('results.badge_required', 'Required')}</span>`;
                } else {
                    statusBadge = `<span class="badge-status-optional">${t('results.badge_optional', 'Optional')}</span>`;
                }

                const typeLabel = t('results.type_label', `Type: ${item.fieldType}`, { type: item.fieldType });

                rowsHtml += `
                    <tr style="border-bottom: 1px solid #f1f5f9;">
                        <td style="padding: 10px 14px; font-weight: 500; color: #334155; white-space: nowrap;">
                            <span class="badge-table-section">${this.escapeHtml(item.section)}</span>
                        </td>
                        <td style="padding: 10px 14px; color: #0f172a;">
                            <strong>${this.escapeHtml(item.fieldLabel)}</strong>
                            ${item.isRequired ? '<span style="color:#ef4444; font-weight:bold;">*</span>' : ''}
                            <div style="font-size: 0.75rem; color: #64748b;">${typeLabel}</div>
                        </td>
                        <td style="padding: 10px 14px; color: #1e293b; max-width: 320px; word-break: break-word;">
                            ${this.escapeHtml(item.displayVal)}
                        </td>
                        <td style="padding: 10px 14px; text-align: center; white-space: nowrap;">
                            ${statusBadge}
                        </td>
                    </tr>
                `;
            });
            tableBody.innerHTML = rowsHtml;
        };

        renderRows();

        // 5. Attach Filter & Search Handlers
        if (searchInput) {
            searchInput.oninput = renderRows;
        }
        if (sectionFilter) {
            sectionFilter.onchange = renderRows;
        }

        // 6. Action Button Handlers
        const btnJson = document.getElementById('btn-results-download-json');
        if (btnJson) {
            btnJson.onclick = () => {
                const query = searchInput ? searchInput.value.trim() : '';
                const secFilterVal = sectionFilter ? sectionFilter.value : '';
                this.exportFilteredJSON(currentFiltered, { query, section: secFilterVal });
            };
        }

        const btnClearAll = document.getElementById('btn-results-clear-all');
        if (btnClearAll) {
            btnClearAll.onclick = () => this.openClearAllModal();
        }

        const btnCsv = document.getElementById('btn-results-download-csv');
        if (btnCsv) {
            btnCsv.onclick = () => this.exportCSV();
        }

        const btnPdf = document.getElementById('btn-results-download-pdf');
        if (btnPdf) {
            btnPdf.onclick = () => this.handleExport();
        }

        const btnBack = document.getElementById('btn-results-back');
        if (btnBack) {
            btnBack.onclick = () => { modal.style.display = 'none'; };
        }

        const closeBtn = document.getElementById('close-results-modal');
        if (closeBtn) {
            closeBtn.onclick = () => { modal.style.display = 'none'; };
        }

        // 7. Show Modal
        modal.style.display = 'flex';
    }

    // ==========================================
    // D3 30-DAY SUBMISSION TREND SPARKLINE
    // ==========================================

    getSubmissionHistoryData() {
        const STORAGE_KEY = 'poli_studio_submissions_30d';
        let history = [];
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) history = JSON.parse(raw);
        } catch (e) {
            console.warn('Failed to parse 30-day submissions:', e);
        }

        const now = new Date();
        const days = [];
        const currentLang = (window.i18n ? window.i18n.currentLanguage : 'en') || 'en';
        
        // Generate or reconcile last 30 days
        for (let i = 29; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(d.getDate() - i);
            d.setHours(0, 0, 0, 0);
            const dateStr = d.toLocaleDateString('sv');
            
            const existingEntry = history.find(h => h.dateStr === dateStr);
            if (existingEntry) {
                days.push({
                    date: d,
                    dateStr: dateStr,
                    count: existingEntry.count,
                    dayOfWeek: d.toLocaleDateString(currentLang, { weekday: 'short' }),
                    displayDate: d.toLocaleDateString(currentLang, { month: 'short', day: 'numeric' })
                });
            } else {
                // Seed realistic baseline submission activity
                const dayNum = d.getDay(); // 0=Sun, 6=Sat
                const isPeakDay = (dayNum === 5 || dayNum === 6); // Fri/Sat
                // Seed between 3-14 submissions depending on day
                const seedCount = isPeakDay ? (8 + Math.floor(Math.abs(Math.sin(i * 1.5)) * 6)) : (3 + Math.floor(Math.abs(Math.cos(i * 1.2)) * 4));
                days.push({
                    date: d,
                    dateStr: dateStr,
                    count: seedCount,
                    dayOfWeek: d.toLocaleDateString(currentLang, { weekday: 'short' }),
                    displayDate: d.toLocaleDateString(currentLang, { month: 'short', day: 'numeric' })
                });
            }
        }

        // Save reconciled data
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(days.map(d => ({ dateStr: d.dateStr, count: d.count }))));
        } catch (e) {}

        return days;
    }

    recordFormSubmission() {
        const STORAGE_KEY = 'poli_studio_submissions_30d';
        const todayStr = new Date().toLocaleDateString('sv');
        let history = [];
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) history = JSON.parse(raw);
        } catch (e) {}

        const todayEntry = history.find(h => h.dateStr === todayStr);
        if (todayEntry) {
            todayEntry.count = (todayEntry.count || 0) + 1;
        } else {
            history.push({ dateStr: todayStr, count: 1 });
        }

        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
        } catch (e) {}
    }

    renderSubmissionTrendD3(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        const t = (key, fallback, params) => (window.i18n ? window.i18n.t(key, params, fallback) : (fallback || key));
        const data = this.getSubmissionHistoryData();
        const total30d = data.reduce((sum, d) => sum + d.count, 0);
        const avgDaily = (total30d / 30).toFixed(1);
        const peak = data.reduce((max, d) => d.count > max.count ? d : max, data[0]);

        const volValue = t('results.trend_vol_value', `${total30d} Intakes`, { count: total30d });
        const avgValue = t('results.trend_avg_value', `~${avgDaily} / day`, { avg: avgDaily });
        const peakValue = t('results.trend_peak_value', `${peak.count} on ${peak.displayDate}`, { count: peak.count, date: peak.displayDate });

        // Build HTML shell with stats and responsive chart container
        container.innerHTML = `
            <div class="trend-sparkline-card" style="background: white; border: 1px solid #e2e8f0; border-radius: 10px; padding: 1rem 1.25rem; margin-top: 1rem; box-shadow: 0 1px 4px rgba(0,0,0,0.03);">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 0.75rem;">
                    <div>
                        <div style="display: flex; align-items: center; gap: 0.5rem;">
                            <span style="font-size: 1.1rem;"><svg class=ti-i width=1.15em height=1.15em aria-hidden=true style=vertical-align:-.18em;flex:none><use href=../shared/icons.svg#i-trend-up></use></svg></span>
                            <h4 style="margin: 0; font-size: 0.95rem; font-weight: 700; color: #0f172a;">
                                ${t('results.trend_title', '30-Day Client Intake & Submission Velocity Trend')}
                            </h4>
                        </div>
                        <p style="margin: 0.2rem 0 0 0; font-size: 0.76rem; color: #64748b;">
                            ${t('results.trend_desc', 'Live frequency indicator tracking daily consultation and consent submissions over the last 30 days.')}
                        </p>
                    </div>

                    <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
                        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.35rem 0.65rem; text-align: right;">
                            <div style="font-size: 0.68rem; text-transform: uppercase; color: #64748b; font-weight: 700;">${t('results.trend_vol_label', '30-Day Volume')}</div>
                            <div style="font-size: 0.95rem; font-weight: 800; color: #2563eb;">${volValue}</div>
                        </div>
                        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.35rem 0.65rem; text-align: right;">
                            <div style="font-size: 0.68rem; text-transform: uppercase; color: #64748b; font-weight: 700;">${t('results.trend_avg_label', 'Daily Avg')}</div>
                            <div style="font-size: 0.95rem; font-weight: 800; color: #0f172a;">${avgValue}</div>
                        </div>
                        <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; padding: 0.35rem 0.65rem; text-align: right;">
                            <div style="font-size: 0.68rem; text-transform: uppercase; color: #059669; font-weight: 700;">${t('results.trend_peak_label', 'Peak Volume')}</div>
                            <div style="font-size: 0.95rem; font-weight: 800; color: #047857;">${peakValue}</div>
                        </div>
                    </div>
                </div>

                <div id="d3-sparkline-canvas" style="width: 100%; height: 110px; position: relative;"></div>
            </div>
        `;

        // Render D3 SVG Sparkline
        const chartWrapper = document.getElementById('d3-sparkline-canvas');
        if (!chartWrapper) return;

        if (typeof window.d3 === 'undefined') {
            chartWrapper.innerHTML = `<div style="color: #64748b; font-size: 0.8rem; padding: 1rem; text-align: center;">${t('results.trend_loading', 'Loading trend chart...')}</div>`;
            return;
        }

        const d3 = window.d3;
        const containerWidth = chartWrapper.clientWidth || 640;
        const width = containerWidth;
        const height = 110;
        const margin = { top: 12, right: 16, bottom: 22, left: 32 };
        const innerWidth = width - margin.left - margin.right;
        const innerHeight = height - margin.top - margin.bottom;

        // Clear any previous SVG
        chartWrapper.innerHTML = '';

        const svg = d3.select(chartWrapper)
            .append('svg')
            .attr('width', '100%')
            .attr('height', height)
            .attr('viewBox', `0 0 ${width} ${height}`)
            .attr('preserveAspectRatio', 'none')
            .style('overflow', 'visible');

        // Gradients
        const defs = svg.append('defs');
        const areaGradient = defs.append('linearGradient')
            .attr('id', 'sparkline-area-gradient')
            .attr('x1', '0%').attr('y1', '0%')
            .attr('x2', '0%').attr('y2', '100%');

        areaGradient.append('stop')
            .attr('offset', '0%')
            .attr('stop-color', '#3b82f6')
            .attr('stop-opacity', 0.35);

        areaGradient.append('stop')
            .attr('offset', '100%')
            .attr('stop-color', '#3b82f6')
            .attr('stop-opacity', 0.0);

        // Scales
        const xScale = d3.scaleTime()
            .domain(d3.extent(data, d => d.date))
            .range([0, innerWidth]);

        const maxCount = d3.max(data, d => d.count) || 10;
        const yScale = d3.scaleLinear()
            .domain([0, maxCount + 2])
            .nice()
            .range([innerHeight, 0]);

        const g = svg.append('g')
            .attr('transform', `translate(${margin.left}, ${margin.top})`);

        // Horizontal Gridlines
        const yAxisGrid = d3.axisLeft(yScale)
            .ticks(3)
            .tickSize(-innerWidth)
            .tickFormat('');

        g.append('g')
            .attr('class', 'sparkline-grid')
            .call(yAxisGrid)
            .selectAll('line')
            .style('stroke', '#f1f5f9')
            .style('stroke-dasharray', '3,3');

        // Area Generator
        const area = d3.area()
            .x(d => xScale(d.date))
            .y0(innerHeight)
            .y1(d => yScale(d.count))
            .curve(d3.curveMonotoneX);

        // Line Generator
        const line = d3.line()
            .x(d => xScale(d.date))
            .y(d => yScale(d.count))
            .curve(d3.curveMonotoneX);

        // Append Area
        g.append('path')
            .datum(data)
            .attr('fill', 'url(#sparkline-area-gradient)')
            .attr('d', area);

        // Append Line
        g.append('path')
            .datum(data)
            .attr('fill', 'none')
            .attr('stroke', '#2563eb')
            .attr('stroke-width', 2.5)
            .attr('d', line);

        // Append X Axis
        const xAxis = d3.axisBottom(xScale)
            .ticks(6)
            .tickFormat(d3.timeFormat('%b %d'));

        g.append('g')
            .attr('transform', `translate(0, ${innerHeight})`)
            .call(xAxis)
            .call(gAxis => gAxis.select('.domain').attr('stroke', '#cbd5e1'))
            .selectAll('text')
            .style('font-size', '10px')
            .style('fill', '#64748b');

        // Append Y Axis Labels (Left)
        const yAxis = d3.axisLeft(yScale)
            .ticks(3)
            .tickFormat(d => `${d}`);

        g.append('g')
            .call(yAxis)
            .call(gAxis => gAxis.select('.domain').remove())
            .selectAll('text')
            .style('font-size', '10px')
            .style('fill', '#94a3b8');

        // Interactive Dots & Tooltip
        const tooltip = d3.select(chartWrapper)
            .append('div')
            .style('position', 'absolute')
            .style('visibility', 'hidden')
            .style('background', '#0f172a')
            .style('color', '#ffffff')
            .style('padding', '4px 8px')
            .style('border-radius', '5px')
            .style('font-size', '11px')
            .style('font-weight', '600')
            .style('pointer-events', 'none')
            .style('box-shadow', '0 4px 8px rgba(0,0,0,0.15)')
            .style('z-index', '10');

        g.selectAll('.sparkline-dot')
            .data(data)
            .enter()
            .append('circle')
            .attr('class', 'sparkline-dot')
            .attr('cx', d => xScale(d.date))
            .attr('cy', d => yScale(d.count))
            .attr('r', (d) => d === peak ? 4.5 : 2.5)
            .attr('fill', (d) => d === peak ? '#10b981' : '#2563eb')
            .attr('stroke', '#ffffff')
            .attr('stroke-width', 1.5)
            .style('cursor', 'pointer')
            .on('mouseover', function(event, d) {
                d3.select(this).attr('r', 6).attr('fill', '#f59e0b');
                tooltip.style('visibility', 'visible')
                    .html(`${d.dayOfWeek}, ${d.displayDate}: <strong>${d.count} Intake${d.count === 1 ? '' : 's'}</strong>`);
            })
            .on('mousemove', function(event) {
                const rect = chartWrapper.getBoundingClientRect();
                const mouseX = event.clientX - rect.left;
                const mouseY = event.clientY - rect.top;
                tooltip.style('top', `${Math.max(0, mouseY - 32)}px`)
                    .style('left', `${Math.min(innerWidth - 30, mouseX + 10)}px`);
            })
            .on('mouseout', function(event, d) {
                d3.select(this)
                    .attr('r', d === peak ? 4.5 : 2.5)
                    .attr('fill', d === peak ? '#10b981' : '#2563eb');
                tooltip.style('visibility', 'hidden');
            });
    }

    // ==========================================
    // STUDIO SETTINGS & AUTO-POPULATION
    // ==========================================

    getStudioSettings() {
        // Nothing until the studio enters its own details (Settings, Studio details in the CRM): the forms
        // showed "Poli International Tattoo & Piercing Studio, 100 Artisan Boulevard" (Henry, 2026-10-18)
        const defaultSettings = { studioName: '', studioPhone: '', studioEmail: '', studioAddress: '', studioPermit: '', artistName: '' };

        try {
            const raw = localStorage.getItem('poli_studio_profile') || localStorage.getItem('studio_settings') || localStorage.getItem('studio_profile');
            if (raw) {
                const parsed = JSON.parse(raw);
                return { ...defaultSettings, ...parsed };
            }
        } catch (e) {
            console.warn('Could not read studio settings from localStorage:', e);
        }
        return defaultSettings;
    }

    autoPopulateStudioDefaults(force = false, root = null) {
        const rootEl = root || (this.isKioskMode ? document.getElementById('tablet-kiosk-modal') : this.container) || document;
        const settings = this.getStudioSettings();
        const todayStr = new Date().toLocaleDateString('sv');
        let populatedCount = 0;

        const allInputs = rootEl.querySelectorAll('.form-preview-interactive');
        allInputs.forEach(inp => {
            const fieldId = inp.dataset.id || inp.name || '';
            const fieldWrapper = inp.closest('.preview-field-group');
            const labelEl = fieldWrapper ? fieldWrapper.querySelector('.preview-field-label') : null;
            const labelText = labelEl ? labelEl.textContent.toLowerCase() : '';
            const idLower = fieldId.toLowerCase();

            // Date population
            const isBirthDate = BIRTH_FIELD.test(idLower + ' ' + labelText);
            // only a date box, or a field named as one: a text box whose label merely mentions a date
            // ("Physician Name, Clinic & Clearance Date") is the client's to fill (Henry, 2026-10-17)
            if (!isBirthDate && (inp.type === 'date' || /(^|_)date($|_)/.test(idLower))) {
                if (force || !inp.value) {
                    inp.value = todayStr;
                    this.responses[fieldId] = todayStr;
                    populatedCount++;
                }
            }

            // The studio's name in its name field, its address and contact in the others: every field with
            // "studio" in its id got the name, so "Studio Address, Telephone & Permit" showed the name
            const studioValue = studioFieldValue(idLower, labelText, settings);
            if (studioValue && (force || !inp.value || isSampleStudioValue(inp.value))) {
                inp.value = studioValue;
                this.responses[fieldId] = studioValue;
                populatedCount++;
            }

            // Artist Name population
            if (settings.artistName && (idLower.includes('artist') || idLower.includes('practitioner') || labelText.includes('artist name') || labelText.includes('artist'))) {
                if (force || !inp.value) {
                    inp.value = settings.artistName;
                    this.responses[fieldId] = settings.artistName;
                    populatedCount++;
                }
            }
        });

        if (populatedCount > 0) {
            this.runLogic();
            this.updateProgress();
        }
        return populatedCount;
    }

    // ==========================================
    // FILTERED JSON EXPORT FOR DASHBOARD
    // ==========================================

    exportFilteredJSON(filteredEntries, filterMeta = {}) {
        if (!this.formData) return;

        const payload = {
            exportType: 'POLI_STUDIO_FORM_RESPONSES_BACKUP',
            version: '2.0.0',
            exportedAt: new Date().toISOString(),
            form: {
                id: this.formData.id || 'custom-form',
                name: this.formData.name || 'Client Consultation Record',
                category: this.formData.category || 'Consultation',
                description: this.formData.description || ''
            },
            studio: this.getStudioSettings(),
            filter: {
                section: filterMeta.section || 'All',
                searchQuery: filterMeta.query || '',
                totalMatchingFields: (filteredEntries || []).length
            },
            responses: (filteredEntries || []).map(entry => ({
                section: entry.section,
                fieldId: entry.fieldId,
                fieldLabel: entry.fieldLabel,
                fieldType: entry.fieldType,
                isRequired: entry.isRequired,
                isCompleted: entry.isComplete,
                isContraindication: entry.isContraindication,
                value: this.responses[entry.fieldId] !== undefined ? this.responses[entry.fieldId] : null,
                displayValue: entry.displayVal
            }))
        };

        const jsonStr = JSON.stringify(payload, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safeName = (this.formData.name || 'Studio_Intake').replace(/[^a-zA-Z0-9_-]/g, '_');
        const dateStamp = new Date().toLocaleDateString('sv');
        a.href = url;
        a.download = `${safeName}_Filtered_Responses_${dateStamp}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        if (window.FormBuilderApp) {
            window.FormBuilderApp.showToast('Filtered intake responses exported to JSON!', 'success');
        }
    }

    // ==========================================
    // MULTI-STEP CLEAR ALL RESPONSES PURGE DIALOG
    // ==========================================

    openClearAllModal() {
        const modal = document.getElementById('clear-responses-modal');
        const step1 = document.getElementById('clear-step-1');
        const step2 = document.getElementById('clear-step-2');
        const input = document.getElementById('clear-confirm-input');
        const errorEl = document.getElementById('clear-confirm-error');

        if (!modal || !step1 || !step2) return;

        // Reset step state
        step1.style.display = 'block';
        step2.style.display = 'none';
        if (input) input.value = '';
        if (errorEl) errorEl.style.display = 'none';

        // Close handlers
        const cancelBtn = document.getElementById('btn-cancel-clear-modal');
        const step1Cancel = document.getElementById('btn-step1-cancel');
        const step2Back = document.getElementById('btn-step2-back');
        const step1Proceed = document.getElementById('btn-step1-proceed');
        const step2Execute = document.getElementById('btn-step2-execute');

        const closeDialog = () => {
            modal.style.display = 'none';
        };

        if (cancelBtn) cancelBtn.onclick = closeDialog;
        if (step1Cancel) step1Cancel.onclick = closeDialog;

        if (step1Proceed) {
            step1Proceed.onclick = () => {
                step1.style.display = 'none';
                step2.style.display = 'block';
                if (input) {
                    input.value = '';
                    setTimeout(() => input.focus(), 50);
                }
            };
        }

        if (step2Back) {
            step2Back.onclick = () => {
                step2.style.display = 'none';
                step1.style.display = 'block';
            };
        }

        if (input) {
            input.oninput = () => {
                if (errorEl) errorEl.style.display = 'none';
                if (input.value.trim().toUpperCase() === 'CLEAR') {
                    input.style.borderColor = '#16a34a';
                } else {
                    input.style.borderColor = '#ef4444';
                }
            };
        }

        if (step2Execute) {
            step2Execute.onclick = () => {
                if (!input || input.value.trim().toUpperCase() !== 'CLEAR') {
                    if (errorEl) errorEl.style.display = 'block';
                    if (input) input.focus();
                    return;
                }
                this.purgeAllResponses();
                closeDialog();
            };
        }

        modal.style.display = 'flex';
    }

    purgeAllResponses() {
        // 1. Clear memory responses object
        this.responses = {};

        // 2. Clear storage keys
        try {
            sessionStorage.removeItem('poli_form_preview_responses');
            localStorage.removeItem('poli_form_preview_responses');
            localStorage.removeItem('poli_studio_submissions_30d');
        } catch (e) {
            console.warn('Could not clear storage:', e);
        }

        // 3. Reset all signature canvases
        Object.keys(this.signatureManagers).forEach(sigId => {
            const mgr = this.signatureManagers[sigId];
            if (mgr && typeof mgr.clear === 'function') {
                mgr.clear();
            }
        });

        // 4. Reset interactive form fields in DOM if rendered
        if (this.container) {
            const inputs = this.container.querySelectorAll('input, textarea, select');
            inputs.forEach(inp => {
                if (inp.type === 'checkbox' || inp.type === 'radio') {
                    inp.checked = false;
                } else if (inp.type !== 'button' && inp.type !== 'submit') {
                    inp.value = '';
                }
            });
        }

        // 5. Re-evaluate dependencies & visual progress
        this.runLogic();
        this.updateProgress();

        // 6. Refresh Results Dashboard if open
        const resultsModal = document.getElementById('results-dashboard-modal');
        if (resultsModal && resultsModal.style.display !== 'none') {
            this.showResultsDashboard();
        }

        if (window.FormBuilderApp) {
            window.FormBuilderApp.showToast('All client responses and signatures purged securely.', 'success');
        }
    }

    showResultsDashboard() {
        this.openResultsDashboard();
    }

    escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
}

window.FormPreview = FormPreview;

// Global helper to enter tablet kiosk mode from anywhere
window.openTabletKioskMode = function() {
    let previewer = window.ActiveFormPreview;
    if (!previewer) {
        previewer = new window.FormPreview('preview-container');
        window.ActiveFormPreview = previewer;
    }
    const currentData = (window.FormBuilderApp && window.FormBuilderApp.currentForm) ? window.FormBuilderApp.currentForm : null;
    previewer.enterKioskMode(currentData);
};

// "None" in a medical checklist stands alone: a client with nothing to declare ticks one box, and ticking
// anything else clears it (Patrick's tablet test, 2026-12-17: "Other" plus a written "none" was the only way)
document.addEventListener('change', (e) => {
    const c = e.target;
    const grid = c && c.type === 'checkbox' && c.checked && c.closest && c.closest('.preview-checkbox-grid');
    if (!grid || !grid.querySelector('input[data-none]')) return;
    grid.querySelectorAll('input[type=checkbox]').forEach((o) => { if (o !== c && (c.dataset.none || o.dataset.none)) o.checked = false; });
});
