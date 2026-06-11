(function (window, document, undefined) {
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

  let buttonTimeout;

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
      const value = getFieldValue(label);
      if (value !== '') {
        fields[field] = value;
      }
    });
    return fields;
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

  function clickHandler(event) {
    event.stopPropagation();
    event.preventDefault();

    collectValues();

    event.target.blur();

    return false;
  }

  function collectValues(labels) {
    if (!labels) {
      labels = document.querySelectorAll('portal-form-label');
    }
    if (labels.length === 0) {
      window.console.log('no labels found');
      return;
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

    window.console.log('fullInfo', fullInfo);
    window.navigator.clipboard.writeText(JSON.stringify(fullInfo));

    setSuccessButton();

    return false;
  }

  function setSuccessButton() {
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

    setTimeout(resetButton, 1500);

    const imageUrl = chrome.runtime.getURL(successImagePath);

    button.classList.add('copied-animated');
    input.value = successText;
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
    const content = document.getElementById('content');
    if (!content) {
      return;
    }

    const observer = new MutationObserver(checkAndToggleButton);
    observer.observe(content, { childList: true, subtree: true });

    checkAndToggleButton();

    window.addEventListener('unload', () => {
      observer.disconnect();
    });
  }

  init();
})(this, this.document);
