(function (window, document, undefined) {
  const EXTENSION_VERSION = '0.2.11';
  const prescriptionIdFieldName = 'vm.Prescription.ID';
  const prescriptionValidToFieldCandidates = [
    'vm.Prescription.ValidTo',
    'vm.Prescription.ValidUntil',
    'vm.Prescription.ExpiryDate',
    'vm.Prescription.ExpirationDate',
  ];
  const patientIdFieldName = 'vm.Patient.PatientIDValue';
  const firstNameFieldName = 'vm.Patient.FirstName';
  const lastNameFieldName = 'vm.Patient.LastName';
  const patientAddressFieldName = 'vm.Patient.AddressText';
  const drugTitleFieldName = 'vm.MedicalTreatment.DrugTitle';
  const usageInstructionsFieldName = 'vm.UseInstructions.UseInstruction';

  const institutionFieldCandidates = [
    'vm.MedicalPractitioner.InstitutionName',
    'vm.MedicalPerson.InstitutionName',
    'vm.MedicalInstitution.Name',
    'vm.MedicalInstitution.Title',
    'vm.HealthCareInstitution.Name',
    'vm.Prescriber.InstitutionName',
    'vm.MedicalPerson.InstitutionTitle',
  ];

  const doctorFirstNameFieldCandidates = [
    'vm.MedicalPractitioner.FirstName',
    'vm.MedicalPerson.FirstName',
    'vm.Prescriber.FirstName',
    'vm.Doctor.FirstName',
  ];

  const doctorLastNameFieldCandidates = [
    'vm.MedicalPractitioner.LastName',
    'vm.MedicalPerson.LastName',
    'vm.Prescriber.LastName',
    'vm.Doctor.LastName',
  ];

  const normalImagePath = 'img/copy-regular-24.png';
  const successImagePath = 'img/check-24.png';
  const normalText = 'Kopēt recepti';
  const successText = 'Nokopēta!';
  const registerDispensingPattern = /Reģistrēt izsniegšanu/i;
  const NAVIGATION_ARCHIVE_EVENT_TYPE = 'dispensing_registered';
  const PENDING_DISPENSE_STORAGE_KEY = 'eveselibaHelper.pendingDispensingArchive';

  let buttonTimeout;
  let archiveTriggerInstalled = false;
  let dispensingCaptureWatch = null;

  function newImportEventId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function normalizeCellText(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function controlLabelText(el) {
    if (!el) {
      return '';
    }
    const root =
      el.closest?.(
        'a.RadButton, button, input[type="submit"], input[type="button"]'
      ) || el;
    const input = root.querySelector?.('input[type="submit"], input[type="button"]');
    const spanBits = root.querySelectorAll
      ? Array.from(root.querySelectorAll('.rbText, .rbPrimary, .rbDecorated')).map(
          (node) => node.textContent
        )
      : [];
    return normalizeCellText(
      [
        input?.value,
        root.getAttribute?.('value'),
        root.getAttribute?.('title'),
        root.getAttribute?.('aria-label'),
        spanBits.join(' '),
        root.textContent,
      ].join(' ')
    );
  }

  function isRegisterDispensingControl(target) {
    return registerDispensingPattern.test(controlLabelText(target));
  }

  function isOurCopyButton(target) {
    return !!target.closest?.('.RadButton.copyButton');
  }

  function resolveArchiveEventType(target) {
    if (isOurCopyButton(target)) {
      return null;
    }
    if (isRegisterDispensingControl(target)) {
      return NAVIGATION_ARCHIVE_EVENT_TYPE;
    }
    return null;
  }

  function findSectionTable(sectionTitlePattern) {
    const headings = document.querySelectorAll(
      'h1, h2, h3, h4, h5, legend, strong, .portal-section-title, .section-title'
    );
    for (const heading of headings) {
      const title = normalizeCellText(heading.textContent);
      if (!sectionTitlePattern.test(title)) {
        continue;
      }
      const container =
        heading.closest(
          'portal-section, .portal-section, fieldset, section, .panel, .card'
        ) || heading.parentElement;
      if (container) {
        const table = container.querySelector('table');
        if (table) {
          return table;
        }
      }
      let sibling = heading.nextElementSibling;
      let steps = 0;
      while (sibling && steps < 8) {
        if (sibling.matches?.('table')) {
          return sibling;
        }
        const nested = sibling.querySelector?.('table');
        if (nested) {
          return nested;
        }
        sibling = sibling.nextElementSibling;
        steps += 1;
      }
    }
    return null;
  }

  function tableHeaderLabels(table) {
    const headerCells = table.querySelectorAll('thead tr th, thead tr td');
    return Array.from(headerCells).map((cell) =>
      normalizeCellText(cell.textContent).toLowerCase()
    );
  }

  function findTableByHeaderLabels(requiredFragments) {
    const tables = document.querySelectorAll('table');
    for (const table of tables) {
      const labels = tableHeaderLabels(table).join(' | ');
      const matches = requiredFragments.every((fragment) =>
        labels.includes(fragment)
      );
      if (matches) {
        return table;
      }
    }
    return null;
  }

  function findDispensingReportsTable() {
    const bySection = findSectionTable(/izsniegšanas ziņojums/i);
    if (bySection) {
      return bySection;
    }
    return findTableByHeaderLabels([
      'datums',
      'izsniegtais daudzums',
      'izrakstītais daudzums',
    ]);
  }

  function readTableHeaderKeys(table) {
    const headerCells = table.querySelectorAll('thead tr th, thead tr td');
    const keys = [];
    headerCells.forEach((cell, index) => {
      const label = normalizeCellText(cell.textContent).toLowerCase();
      if (label.includes('datums')) {
        keys[index] = 'date';
      } else if (label.includes('ārstniecības līdzeklis') || label.includes('arstniecibas lidzeklis')) {
        keys[index] = 'product';
      } else if (label.includes('izsniegtais daudzums')) {
        keys[index] = 'dispensed_amount';
      } else if (label.includes('izrakstītais daudzums')) {
        keys[index] = 'prescribed_amount';
      } else if (label === 'cena') {
        keys[index] = 'price';
      } else if (label.includes('āl summa') || label.includes('al summa') || label.includes('ālsumma')) {
        keys[index] = 'product_sum';
      } else if (label.includes('statuss')) {
        keys[index] = 'status';
      } else if (label.includes('farmaceita pakalpojuma')) {
        keys[index] = 'pharmacist_fee';
      } else if (label.includes('aptieka')) {
        keys[index] = 'pharmacy';
      } else if (label.includes('darbības') || label.includes('darbibas')) {
        keys[index] = 'actions';
      } else if (label.includes('diagnozes kods')) {
        keys[index] = 'code';
      } else if (label.includes('diagnozes nosaukums')) {
        keys[index] = 'name';
      } else if (label.includes('pamatdiagnoze')) {
        keys[index] = 'primary';
      } else if (label === '') {
        keys[index] = index === 0 ? 'status' : `col_${index}`;
      }
    });
    return keys;
  }

  function mapRowCells(cells, keys, rowShape) {
    const row = { ...rowShape };
    cells.forEach((cell, index) => {
      const value = normalizeCellText(cell.textContent);
      const key = keys[index];
      if (!key) {
        if (index === 0 && !row.status && /^(jauns|reģistr|izsnieg)/i.test(value)) {
          row.status = value;
        }
        return;
      }
      if (key.startsWith('col_') && index === 0 && !row.status) {
        row.status = value;
        return;
      }
      row[key] = value;
    });
    return row;
  }

  function collectDiagnosisTable() {
    const table = findSectionTable(/^Diagnoze$/i);
    if (!table) {
      return [];
    }
    const keys = readTableHeaderKeys(table);
    const rows = [];
    table.querySelectorAll('tbody tr').forEach((tr) => {
      const cells = tr.querySelectorAll('td, th');
      if (!cells.length) {
        return;
      }
      const row = mapRowCells(cells, keys, {
        primary: '',
        code: '',
        name: '',
      });
      if (row.primary || row.code || row.name) {
        if (!row.primary && (row.code || row.name)) {
          row.primary = 'Pamatdiagnoze';
        }
        rows.push(row);
      }
    });
    return rows;
  }

  function collectDispensingReportsTable() {
    const table = findDispensingReportsTable();
    if (!table) {
      return [];
    }
    const keys = readTableHeaderKeys(table);
    const headerCount = table.querySelectorAll('thead tr th, thead tr td').length;
    const rows = [];
    table.querySelectorAll('tbody tr').forEach((tr) => {
      const cells = tr.querySelectorAll('td, th');
      if (!cells.length) {
        return;
      }
      let rowKeys = keys;
      if (cells.length > headerCount && headerCount > 0) {
        const extraLeading = cells.length - headerCount;
        rowKeys = [];
        for (let i = 0; i < extraLeading; i += 1) {
          rowKeys[i] = i === 0 ? 'status' : `col_${i}`;
        }
        keys.forEach((key, index) => {
          rowKeys[index + extraLeading] = key;
        });
      } else if (
        cells.length === headerCount + 1 &&
        !rowKeys[0] &&
        /^(jauns|reģistr|izsnieg)/i.test(normalizeCellText(cells[0]?.textContent))
      ) {
        rowKeys = ['status', ...keys];
      }
      const row = mapRowCells(cells, rowKeys, {
        status: '',
        date: '',
        product: '',
        dispensed_amount: '',
        prescribed_amount: '',
        price: '',
        product_sum: '',
        pharmacist_fee: '',
        pharmacy: '',
        actions: '',
      });
      if (row.actions) {
        row.actions = row.actions.replace(/\s*\|\s*/g, ' | ').trim();
      }
      const hasData = Object.entries(row).some(([key, value]) => {
        if (key === 'actions') {
          return false;
        }
        return value !== '';
      });
      if (hasData) {
        rows.push(row);
      }
    });
    return rows;
  }

  function dispensingRowDataScore(row) {
    if (!row || typeof row !== 'object') {
      return 0;
    }
    let score = 0;
    ['date', 'product', 'dispensed_amount', 'prescribed_amount', 'price', 'pharmacy'].forEach(
      (key) => {
        if (normalizeCellText(row[key])) {
          score += 1;
        }
      }
    );
    const status = normalizeCellText(row.status).toLowerCase();
    if (status && status !== 'jauns') {
      score += 2;
    }
    if (normalizeCellText(row.pharmacy)) {
      score += 2;
    }
    return score;
  }

  function dispensingReportsPayloadScore(rows) {
    if (!Array.isArray(rows) || rows.length === 0) {
      return 0;
    }
    return rows.reduce((sum, row) => sum + dispensingRowDataScore(row), 0);
  }

  function isDispensingArchiveReady(rows) {
    if (!Array.isArray(rows) || rows.length === 0) {
      return false;
    }
    if (dispensingReportsPayloadScore(rows) >= 3) {
      return true;
    }
    return rows.some((row) => {
      const status = normalizeCellText(row?.status).toLowerCase();
      return (
        normalizeCellText(row?.pharmacy) !== '' ||
        (status !== '' && status !== 'jauns' && normalizeCellText(row?.date) !== '')
      );
    });
  }

  function readPendingDispensingArchive() {
    try {
      const raw = window.sessionStorage.getItem(PENDING_DISPENSE_STORAGE_KEY);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return null;
      }
      return parsed;
    } catch (_error) {
      return null;
    }
  }

  function markPendingDispensingArchive(prescriptionId) {
    const entry = {
      prescriptionId: String(prescriptionId || '').trim(),
      startedAt: Date.now(),
    };
    try {
      window.sessionStorage.setItem(PENDING_DISPENSE_STORAGE_KEY, JSON.stringify(entry));
    } catch (_error) {
      // ignore quota / privacy mode
    }
    return entry;
  }

  function clearPendingDispensingArchive() {
    try {
      window.sessionStorage.removeItem(PENDING_DISPENSE_STORAGE_KEY);
    } catch (_error) {
      // ignore
    }
  }

  function stopDispensingCaptureWatch() {
    if (!dispensingCaptureWatch) {
      return;
    }
    if (dispensingCaptureWatch.observer) {
      dispensingCaptureWatch.observer.disconnect();
    }
    if (dispensingCaptureWatch.timer) {
      window.clearInterval(dispensingCaptureWatch.timer);
    }
    if (dispensingCaptureWatch.timeout) {
      window.clearTimeout(dispensingCaptureWatch.timeout);
    }
    dispensingCaptureWatch = null;
  }

  async function tryFlushPendingDispensingArchive(options = {}) {
    const pending = readPendingDispensingArchive();
    if (!pending) {
      return false;
    }
    if (Date.now() - Number(pending.startedAt || 0) > 120000) {
      clearPendingDispensingArchive();
      stopDispensingCaptureWatch();
      return false;
    }

    const payload = buildApiPayload(NAVIGATION_ARCHIVE_EVENT_TYPE);
    if (!payload) {
      return false;
    }

    const currentId = String(payload.summary?.prescriptionId || '').trim();
    if (pending.prescriptionId && currentId && pending.prescriptionId !== currentId) {
      return false;
    }

    const rows = payload.dispensingReports || [];
    if (!isDispensingArchiveReady(rows)) {
      return false;
    }

    clearPendingDispensingArchive();
    stopDispensingCaptureWatch();

    window.console.info(
      '[eveseliba-helper] Dispensing archive flush',
      currentId || '(nav id)',
      rows.length,
      'row(s)'
    );

    const sendPromise = sendPrescriptionToSaulesaptieka(payload);
    try {
      const result = await Promise.race([
        sendPromise,
        new Promise((resolve) => {
          window.setTimeout(
            () =>
              resolve({
                ok: false,
                message:
                  'Serveris neatbildēja 12 s pēc izsniegšanas reģistrācijas. Pārbaudiet paplašinājuma opciju “Pēdējā importa aktivitāte”.',
              }),
            12000
          );
        }),
      ]);
      if (options.silent !== true) {
        showArchiveToast(result);
      }
      return !!result?.ok;
    } catch (error) {
      if (options.silent !== true) {
        showArchiveToast({
          ok: false,
          message: String(error),
          error: String(error),
        });
      }
      return false;
    }
  }

  function scheduleDispensingArchiveCapture() {
    stopDispensingCaptureWatch();

    const observer = new MutationObserver(() => {
      void tryFlushPendingDispensingArchive({ silent: true });
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    const timer = window.setInterval(() => {
      void tryFlushPendingDispensingArchive({ silent: true });
    }, 400);

    const timeout = window.setTimeout(() => {
      stopDispensingCaptureWatch();
      const pending = readPendingDispensingArchive();
      if (!pending) {
        return;
      }
      void tryFlushPendingDispensingArchive();
    }, 45000);

    dispensingCaptureWatch = { observer, timer, timeout };

    window.setTimeout(() => {
      void tryFlushPendingDispensingArchive({ silent: true });
    }, 250);
    window.setTimeout(() => {
      void tryFlushPendingDispensingArchive({ silent: true });
    }, 1200);
    window.setTimeout(() => {
      void tryFlushPendingDispensingArchive({ silent: true });
    }, 3500);
  }

  function beginDispensingRegistrationArchiveCapture(eventType) {
    const payload = buildApiPayload(eventType);
    const prescriptionId = payload?.summary?.prescriptionId || '';
    markPendingDispensingArchive(prescriptionId);
    window.console.info(
      '[eveseliba-helper] Waiting for izsniegšanas ziņojums pēc reģistrācijas',
      prescriptionId || '(nav id)'
    );
    scheduleDispensingArchiveCapture();
  }

  function getFieldValue(label) {
    const valueEl = label.querySelector('.ng-binding[ng-bind-html=field]');
    return valueEl ? String(valueEl.innerText || '').trim() : '';
  }

  function getLabelCaption(label) {
    const fromAttr = label.getAttribute('label') || label.getAttribute('caption');
    if (fromAttr) {
      return String(fromAttr).trim().replace(/:$/, '');
    }

    const captionEl = label.querySelector(
      '.field-label, .portal-form-label-caption, .form-label, label'
    );
    if (captionEl) {
      return String(captionEl.textContent || '').trim().replace(/:$/, '');
    }

    return '';
  }

  function buildFieldMap(labels) {
    const fields = {};
    Array.from(labels).forEach((label) => {
      const field = label.getAttribute('field');
      if (!field) {
        return;
      }
      fields[field] = getFieldValue(label);
    });
    return fields;
  }

  function buildFieldsByCaption(labels) {
    const fieldsByCaption = {};
    Array.from(labels).forEach((label) => {
      const value = getFieldValue(label);
      if (value === '') {
        return;
      }

      const caption =
        getLabelCaption(label) ||
        String(label.innerText || '')
          .replace(value, '')
          .trim()
          .replace(/:$/, '');
      if (!caption) {
        return;
      }

      const field = label.getAttribute('field') || '';
      const key = field ? `${caption} [${field}]` : caption;
      fieldsByCaption[key] = value;
    });
    return fieldsByCaption;
  }

  function runtimeApi() {
    return typeof browser !== 'undefined' ? browser : chrome;
  }

  function sendPrescriptionToSaulesaptieka(apiPayload) {
    const api = runtimeApi();
    return new Promise((resolve) => {
      try {
        api.runtime.sendMessage(
          {
            type: 'EVeselibaPrescriptionImport',
            payload: apiPayload,
          },
          (response) => {
            if (api.runtime.lastError) {
              const err = {
                ok: false,
                message: api.runtime.lastError.message,
                error: api.runtime.lastError.message,
              };
              window.console.warn('Saulesaptieka import:', err.message);
              resolve(err);
              return;
            }
            resolve(
              response || {
                ok: false,
                message: 'Nav atbildes no paplašinājuma fona skripta.',
                error: 'no_response',
              }
            );
          }
        );
      } catch (error) {
        const err = { ok: false, message: String(error), error: String(error) };
        window.console.warn('Saulesaptieka import error', error);
        resolve(err);
      }
    });
  }

  function archiveStatusLine(result) {
    if (!result) {
      return 'Kļūda: nav atbildes no paplašinājuma fona skripta.';
    }
    if (result.ok) {
      const id = result.id ?? result.body?.id;
      const updated =
        result.updated === true || result.body?.updated === true;
      if (id != null && id !== '') {
        return updated
          ? `Atjaunināta arhīvā (#${id})`
          : `Saglabāta arhīvā (#${id})`;
      }
      return 'Saglabāta arhīvā.';
    }
    if (result.skipped && result.reason === 'missing_token') {
      return 'Kļūda: nav importa tokens. Atveriet paplašinājuma opcijas un saglabājiet.';
    }
    const http =
      result.status != null ? `HTTP ${result.status}` : '';
    const detail = result.message || result.error || '';
    const parts = ['Kļūda: arhīvs nesaglabāts'];
    if (http) {
      parts.push(http);
    }
    if (detail) {
      parts.push(detail);
    }
    return parts.join(' — ');
  }

  function showArchiveToast(result) {
    let host = document.getElementById('eveseliba-archive-toast');
    if (!host) {
      host = document.createElement('div');
      host.id = 'eveseliba-archive-toast';
      host.setAttribute('role', 'status');
      const anchor =
        document.querySelector('.RadButton.copyButton')?.parentElement ||
        document.querySelector('.portalBreadcrumbs')?.parentElement ||
        document.body;
      anchor.appendChild(host);
    }

    const ok = result && result.ok;
    host.className = ok ? 'eveseliba-archive-toast ok' : 'eveseliba-archive-toast err';
    host.textContent = archiveStatusLine(result);

    window.clearTimeout(showArchiveToast._hideTimer);
    const hideMs = ok ? 12000 : 20000;
    showArchiveToast._hideTimer = window.setTimeout(() => {
      host.textContent = '';
      host.className = 'eveseliba-archive-toast';
    }, hideMs);
  }

  function pickField(fields, candidates) {
    for (const name of candidates) {
      if (fields[name]) {
        return fields[name];
      }
    }
    return '';
  }

  function pickFieldByPattern(fields, pattern) {
    for (const [key, value] of Object.entries(fields)) {
      if (pattern.test(key) && !/Patient/i.test(key)) {
        return value;
      }
    }
    return '';
  }

  function pickFieldByCaption(labels, captionPattern) {
    for (const label of labels) {
      const value = getFieldValue(label);
      if (!value) {
        continue;
      }

      const caption =
        getLabelCaption(label) ||
        label.innerText.replace(value, '').trim().replace(/:$/, '');
      if (captionPattern.test(caption)) {
        return value;
      }
    }
    return '';
  }

  function findPractitionerSectionRoot() {
    const candidates = document.querySelectorAll(
      'h1, h2, h3, h4, h5, legend, .section-title, .portal-section-title, strong, span, div'
    );

    for (const el of candidates) {
      const text = String(el.textContent || '').trim();
      if (!/Ārstniecības persona/i.test(text) || text.length > 60) {
        continue;
      }

      return (
        el.closest(
          'portal-section, .portal-section, fieldset, .form-section, .panel, .card, section'
        ) || el.parentElement
      );
    }

    return null;
  }

  function collectPractitionerFieldsByCaption(sectionRoot) {
    if (!sectionRoot) {
      return {};
    }

    const out = {};
    sectionRoot.querySelectorAll('portal-form-label').forEach((label) => {
      const caption = getLabelCaption(label);
      const value = getFieldValue(label);
      if (!caption || !value) {
        return;
      }

      if (/^Nosaukums$/i.test(caption)) {
        out.institutionName = value;
      } else if (/^Vārds$/i.test(caption)) {
        out.doctorFirstName = value;
      } else if (/^Uzvārds$/i.test(caption)) {
        out.doctorLastName = value;
      }
    });

    return out;
  }

  function addButton() {
    if (!!document.querySelector('.RadButton.copyButton')) {
      return;
    }

    const breadCrumbs = document.querySelector('.portalBreadcrumbs');
    if (!breadCrumbs) {
      return;
    }

    const imageUrl = chrome.runtime.getURL(normalImagePath);

    const input = document.createElement('input');
    input.setAttribute('type', 'submit');
    input.setAttribute('value', normalText);
    input.style.backgroundImage = `url(${imageUrl})`;

    const copyButton = document.createElement('a');
    copyButton.className =
      'RadButton RadButton_Default rbSkinnedButton copyButton';
    copyButton.appendChild(input);
    copyButton.addEventListener('click', clickHandler);

    breadCrumbs.parentElement.appendChild(copyButton);
  }

  function removeButton() {
    if (!document.querySelector('.RadButton.copyButton')) {
      return;
    }

    document.querySelector('.RadButton.copyButton').remove();
  }

  async function clickHandler(event) {
    event.stopPropagation();
    event.preventDefault();

    await collectValues();

    event.target.blur();

    return false;
  }

  function buildApiPayload(importEventType) {
    const labels = document.querySelectorAll('portal-form-label');
    if (labels.length === 0) {
      return null;
    }

    const fields = buildFieldMap(labels);
    const practitionerFromSection = collectPractitionerFieldsByCaption(
      findPractitionerSectionRoot()
    );

    const fullInfo = {
      prescriptionId: fields[prescriptionIdFieldName] || '',
      prescriptionValidTo:
        pickField(fields, prescriptionValidToFieldCandidates) ||
        pickFieldByPattern(fields, /^vm\.Prescription\..*(Valid|Expir)/i) ||
        pickFieldByCaption(labels, /Derīguma termiņš/i) ||
        '',
      prescriptionIssueDate:
        pickField(fields, [
          'vm.Prescription.IssueDate',
          'vm.Prescription.IssuedAt',
          'vm.Prescription.Date',
          'vm.Prescription.PrescriptionDate',
        ]) || pickFieldByCaption(labels, /Izrakstīšanas datums/i) ||
        '',
      prescriptionStatusText:
        pickField(fields, [
          'vm.Prescription.StatusText',
          'vm.Prescription.Status',
          'vm.Prescription.State',
        ]) || pickFieldByCaption(labels, /^Statuss$/i) ||
        '',
      prescribedAmount:
        pickField(fields, [
          'vm.MedicalTreatment.PrescribedAmount',
          'vm.MedicalTreatment.Quantity',
          'vm.Prescription.PrescribedQuantity',
          'vm.MedicalTreatment.DispensableAmount',
        ]) ||
        pickFieldByCaption(labels, /^Izrakstītais daudzums$/i) ||
        pickFieldByCaption(labels, /Izsniedzamais daudzums/i) ||
        '',
      remainingAmount:
        pickField(fields, [
          'vm.MedicalTreatment.RemainingAmount',
          'vm.Prescription.RemainingQuantity',
        ]) || pickFieldByCaption(labels, /^Atlikušais daudzums$/i) ||
        '',
      prescribedUnit:
        pickField(fields, [
          'vm.MedicalTreatment.PrescribedUnit',
          'vm.MedicalTreatment.Unit',
          'vm.MedicalTreatment.AmountUnit',
          'vm.MedicalTreatment.DrugUnit',
          'vm.MedicalTreatment.DosageUnit',
          'vm.Prescription.PrescribedUnit',
          'vm.Prescription.Unit',
        ]) ||
        pickFieldByPattern(fields, /MedicalTreatment\..*(Unit|AmountUnit)$/i) ||
        pickFieldByCaption(labels, /Izrakstītais daudzums mērvienība/i) ||
        pickFieldByCaption(labels, /^Mērvienība$/i) ||
        '',
      patientId: fields[patientIdFieldName] || '',
      firstName: fields[firstNameFieldName] || '',
      lastName: fields[lastNameFieldName] || '',
      patientAddress: fields[patientAddressFieldName] || '',
      drugTitle: fields[drugTitleFieldName] || '',
      usageInstructions: fields[usageInstructionsFieldName] || '',
      institutionName:
        pickField(fields, institutionFieldCandidates) ||
        pickFieldByPattern(fields, /Institution.*(Name|Title)$/i) ||
        practitionerFromSection.institutionName ||
        '',
      doctorFirstName:
        pickField(fields, doctorFirstNameFieldCandidates) ||
        pickFieldByPattern(fields, /(MedicalPerson|Practitioner|Prescriber|Doctor)\.FirstName$/i) ||
        practitionerFromSection.doctorFirstName ||
        '',
      doctorLastName:
        pickField(fields, doctorLastNameFieldCandidates) ||
        pickFieldByPattern(fields, /(MedicalPerson|Practitioner|Prescriber|Doctor)\.LastName$/i) ||
        practitionerFromSection.doctorLastName ||
        '',
    };

    const occurredAt = new Date().toISOString();

    return {
      summary: fullInfo,
      allFields: fields,
      fieldsByCaption: buildFieldsByCaption(labels),
      diagnoses: collectDiagnosisTable(),
      dispensingReports: collectDispensingReportsTable(),
      capturedAt: occurredAt,
      importEvent: {
        type: importEventType || 'prescription_copy',
        id: newImportEventId(),
        occurredAt,
      },
    };
  }

  async function flushArchivePayloadBeforeNavigate(eventType, payload) {
    const body = payload || buildApiPayload(eventType);
    if (!body) {
      const fail = {
        ok: false,
        message:
          'Nevar savākt receptes datus (nav portal-form-label). Arhīvs netika sūtīts.',
      };
      showArchiveToast(fail);
      window.console.warn('[eveseliba-helper] buildApiPayload tukšs:', eventType);
      return;
    }

    const sendPromise = sendPrescriptionToSaulesaptieka(body);
    try {
      const result = await Promise.race([
        sendPromise,
        new Promise((resolve) => {
          window.setTimeout(
            () =>
              resolve({
                ok: false,
                message:
                  'Serveris neatbildēja 8 s (lapa varēja aizvērties). Pārbaudiet paplašinājuma opciju “Pēdējā importa aktivitāte” un fona skripta konsoli.',
              }),
            8000
          );
        }),
      ]);
      showArchiveToast(result);
    } catch (error) {
      showArchiveToast({
        ok: false,
        message: String(error),
        error: String(error),
      });
    }
  }

  async function collectValues() {
    const payload = buildApiPayload('prescription_copy');
    if (!payload) {
      window.console.log('no labels found');
      showArchiveToast({
        ok: false,
        message: 'Nav portal-form-label — datus nevar savākt.',
      });
      return;
    }

    window.console.log('fullInfo', payload.summary);
    await window.navigator.clipboard.writeText(JSON.stringify(payload.summary));

    const archiveResult = await sendPrescriptionToSaulesaptieka(payload);

    if (!archiveResult.ok) {
      window.console.warn('Saulesaptieka arhīvs', archiveResult);
    }

    setSuccessButton(archiveResult);
    showArchiveToast(archiveResult);

    return false;
  }

  const onArchiveTriggerPointerCapture = (() => {
    let last = { type: '', at: 0 };
    return function onArchiveTriggerPointerCapture(event) {
      const eventType = resolveArchiveEventType(event.target);
      if (!eventType || eventType !== NAVIGATION_ARCHIVE_EVENT_TYPE) {
        return;
      }

      const now = Date.now();
      if (last.type === eventType && now - last.at < 900) {
        return;
      }
      last = { type: eventType, at: now };

      window.console.info(
        '[eveseliba-helper] Archive trigger',
        eventType,
        event.type
      );

      beginDispensingRegistrationArchiveCapture(eventType);
    };
  })();

  function installArchiveTriggerListeners() {
    if (archiveTriggerInstalled) {
      return;
    }
    archiveTriggerInstalled = true;
    const opts = { capture: true, passive: true };
    document.addEventListener('pointerdown', onArchiveTriggerPointerCapture, opts);
    document.addEventListener('mousedown', onArchiveTriggerPointerCapture, opts);
    document.addEventListener('click', onArchiveTriggerPointerCapture, opts);
    window.console.info(
      '[eveseliba-helper] Archive trigger listeners installed (v',
      EXTENSION_VERSION,
      ')'
    );
  }

  function uninstallArchiveTriggerListeners() {
    if (!archiveTriggerInstalled) {
      return;
    }
    const opts = { capture: true, passive: true };
    document.removeEventListener('pointerdown', onArchiveTriggerPointerCapture, opts);
    document.removeEventListener('mousedown', onArchiveTriggerPointerCapture, opts);
    document.removeEventListener('click', onArchiveTriggerPointerCapture, opts);
    archiveTriggerInstalled = false;
  }

  function setSuccessButton(archiveResult) {
    if (buttonTimeout) {
      clearTimeout(buttonTimeout);
    }

    const button = document.querySelector('.RadButton.copyButton');
    if (!button) {
      return;
    }

    const input = button.querySelector('input');
    if (!input) {
      return;
    }

    const archiveOk = archiveResult && archiveResult.ok;
    const delay = archiveOk ? 1500 : 3500;

    setTimeout(resetButton, delay);

    const imageUrl = chrome.runtime.getURL(successImagePath);

    button.classList.add('copied-animated');
    if (archiveOk) {
      input.value = successText;
    } else if (archiveResult && archiveResult.skipped) {
      input.value = 'Nokopēta (bez arhīva)';
    } else if (archiveResult && archiveResult.status) {
      input.value = `Nokopēta! Arhīvs ${archiveResult.status}`;
    } else {
      input.value = 'Nokopēta! Arhīvs — kļūda';
    }
    input.style.backgroundImage = `url(${imageUrl})`;
  }

  function resetButton() {
    const button = document.querySelector('.RadButton.copyButton');
    if (!button) {
      return;
    }

    const input = button.querySelector('input');
    if (!input) {
      return;
    }

    const imageUrl = chrome.runtime.getURL(normalImagePath);

    button.classList.remove('copied-animated');
    input.value = normalText;
    input.style.backgroundImage = `url(${imageUrl})`;
  }

  function checkAndToggleButton() {
    const prescriptionIdExists =
      document.querySelector(
        `portal-form-label[field="${prescriptionIdFieldName}"]`
      ) != null;
    const buttonExists =
      document.querySelector('.RadButton.copyButton') != null;

    if (prescriptionIdExists && !buttonExists) {
      addButton();
    } else if (!prescriptionIdExists && buttonExists) {
      removeButton();
    }
  }

  function init() {
    window.console.info(
      '[eveseliba-helper] content script',
      EXTENSION_VERSION,
      window.location.href
    );
    installArchiveTriggerListeners();

    window.addEventListener('pageshow', () => {
      if (readPendingDispensingArchive()) {
        scheduleDispensingArchiveCapture();
      } else {
        window.setTimeout(() => {
          void tryFlushPendingDispensingArchive({ silent: true });
        }, 800);
      }
    });

    if (readPendingDispensingArchive()) {
      scheduleDispensingArchiveCapture();
    }

    const content = document.getElementById('content');
    if (!content) {
      window.console.warn(
        '[eveseliba-helper] #content nav atrasts — Kopēt recepti novērošana izlaista; archive trigger joprojām aktīvs'
      );
      window.addEventListener('unload', () => uninstallArchiveTriggerListeners());
      return;
    }

    const observer = new MutationObserver(checkAndToggleButton);
    observer.observe(content, { childList: true, subtree: true });
    checkAndToggleButton();

    window.addEventListener('unload', () => {
      observer.disconnect();
      uninstallArchiveTriggerListeners();
    });
  }

  init();
})(this, this.document);
