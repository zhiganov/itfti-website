import { el, link } from './dom.js';
import { linkSegments } from './linkify.js';
import { httpsUrl, provenanceLabel, stateLabel, flaggedState } from './profile.js';
import { areaTags } from './area-view.js';
import { accountName, handleOf } from './account-names.js';
import { evidenceLink } from './evidence.js';

// extra goes in the name column, after the bio: an organisation line (#136).
export function identityView(did, identity, warning = '', extra = null) {
  return el('section', { className: 'identity', 'aria-label': 'Bluesky identity' },
    identity?.avatar && el('img', {
      className: 'avatar', src: identity.avatar, alt: '', width: 88, height: 88,
      referrerpolicy: 'no-referrer',
      onError: (event) => { event.currentTarget.hidden = true; },
    }),
    el('div', {},
      el('h2', { className: 'person-name' }, accountName(identity)),
      link(`https://bsky.app/profile/${encodeURIComponent(did)}`, handleOf(identity) || 'View on Bluesky'),
      identity?.description && el('p', { className: 'bio' }, linkedText(identity.description)),
      extra,
      warning && el('p', { className: 'hint' }, warning),
    ),
  );
}

const USER_LINK_REL = 'nofollow noopener noreferrer ugc';

// Links typed into free text open in a new tab and carry no endorsement.
export function linkedText(text) {
  return linkSegments(text).map((segment) => (segment.href
    ? link(segment.href, segment.text, { target: '_blank', rel: USER_LINK_REL })
    : segment.text));
}

export function recordView(record) {
  const reports = record.reports || [];
  return el('div', { className: 'record' },
    el('section', { className: 'work-section' },
      el('h2', {}, 'What I’m working on'),
      el('p', { className: 'work-summary' }, linkedText(record.summary)),
      areaTags(record.areas),
    ),
    reports.length > 0 && el('section', { className: 'work-section' },
      el('h2', {}, 'Reports & learning'),
      el('p', { className: 'hint reports-note' }, 'Report bases are declared by the author; see each report for its review.'),
      el('ul', { className: 'reports' }, reports.map(reportView)),
    ),
    (record.supportProfile || record.badge) && el('section', { className: 'work-section' },
      el('h2', {}, 'Support & further detail'),
      el('ul', { className: 'plain-links' },
        record.supportProfile && el('li', {}, link(httpsUrl(record.supportProfile), 'How to support my work')),
        record.badge && el('li', {}, link(httpsUrl(record.badge), 'View my impact card')),
      ),
    ),
  );
}

export function reportView(report) {
  const flagged = flaggedState(report.state);
  const status = report.statusUrl && link(httpsUrl(report.statusUrl), 'Check report status', { className: 'report-status' });
  return el('li', { className: flagged ? `report-flagged report-${report.state}` : undefined },
    flagged && el('p', { className: 'report-flag' }, report.state === 'withdrawn' ? 'Withdrawn' : 'Corrected'),
    flagged && status,
    evidenceLink(report.url, report.title || report.id, { className: 'report-title' }),
    el('p', { className: 'report-context' },
      `${provenanceLabel(report.provenance)} · ${stateLabel(report.state)} · revision ${report.revision}`,
    ),
    report.period && el('p', { className: 'hint' }, report.period),
    !flagged && status,
  );
}
