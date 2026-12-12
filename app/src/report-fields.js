import { el, field } from './dom.js';
import { PROVENANCE, REPORT_STATES, provenanceLabel, stateLabel } from './profile.js';
import { EVIDENCE_HINT } from './evidence.js';

const names = ['id', 'title', 'url', 'revision', 'period', 'published', 'provenance', 'state', 'statusUrl'];

export function reportFieldValues(report) {
  const values = { ...report };
  for (const name of names) values[name] = report[name] || '';
  return values;
}

export function collectReports(data, reports) {
  return reports.map((report, index) => {
    const result = { ...report };
    for (const name of names) result[name] = data.get(`reports.${index}.${name}`) || '';
    return result;
  });
}

// Project reports can also be public ATProto records (#130); profile reports stay web links.
export function reportEditor(report, index, remove, { records = false, error = '' } = {}) {
  const prefix = `reports.${index}.`;
  const url = field('Public report URL', prefix + 'url', report.url, records
    ? { type: 'text', inputmode: 'url', spellcheck: 'false', autocomplete: 'off', required: true, maxlength: '2048', help: EVIDENCE_HINT }
    : { type: 'url', required: true, maxlength: '2048' });
  if (error) {
    const input = url.querySelector('input');
    const id = `reports-${index}-url-error`;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
    url.append(el('p', { id, className: 'field-error' }, error));
  }
  return el('fieldset', { className: 'report-editor' },
    el('legend', {}, `Report ${index + 1}`),
    field('Report title (optional)', prefix + 'title', report.title, { maxlength: '1200' }),
    url,
    el('div', { className: 'field-pair' },
      field('Report ID', prefix + 'id', report.id, { required: true, maxlength: '128', help: 'A stable name, such as learning-2026.' }),
      field('Revision', prefix + 'revision', report.revision, { required: true, maxlength: '64', help: 'The exact version this link describes.' }),
    ),
    el('div', { className: 'field-pair' },
      field('Report basis', prefix + 'provenance', report.provenance || 'self-report', { options: PROVENANCE, optionLabel: provenanceLabel }),
      field('Report status', prefix + 'state', report.state || 'current', { options: REPORT_STATES, optionLabel: stateLabel }),
    ),
    el('p', { className: 'hint' }, 'Describe the report’s actual review basis. Linking it here adds no review or certification.'),
    el('details', {},
      el('summary', {}, 'Period, publication date and status link'),
      field('Period (optional)', prefix + 'period', report.period, { maxlength: '64' }),
      field('Publication timestamp (optional)', prefix + 'published', report.published, { placeholder: '2026-11-16T12:00:00Z' }),
      field('Status URL (optional)', prefix + 'statusUrl', report.statusUrl, { type: 'url', maxlength: '2048' }),
    ),
    el('button', { type: 'button', className: 'text-button', onClick: remove }, `Remove report ${index + 1}`),
  );
}
