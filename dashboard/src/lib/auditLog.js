const STORAGE_KEY = 'os_audit_log_v1';
const MAX_ENTRIES = 1000;

const localDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const read = () => {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Audit log data is invalid.');
  return parsed;
};

const write = (entries) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
};

const entryId = (jobId, clipIndex) => `${jobId}:${clipIndex}`;
const csvEntryId = (date, index) => `csv:${date}:${index}`;

const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
};

const csvCell = (value) => {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export const todayAuditDate = () => localDate();

export const readAuditLog = () => read();

export const listAuditLogForDate = (date) =>
  read()
    .filter((entry) => entry.date === date)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

export const describeAuditSource = (data) => {
  if (data?.type === 'url') return { type: 'url', label: data.payload || 'URL' };
  if (data?.type === 'file') return { type: 'upload', label: data.payload?.name || 'Uploaded file' };
  if (data?.type === 'thumbnail_session') return { type: 'thumbnail', label: 'YouTube Studio' };
  return { type: 'unknown', label: 'Unknown source' };
};

export const recordGeneratedAudit = ({ jobId, clipIndex, video, fileName, source }) => {
  if (!jobId || !Number.isInteger(clipIndex)) return;
  const entries = read();
  const id = entryId(jobId, clipIndex);
  const existing = entries.find((entry) => entry.id === id);
  const next = {
    id,
    date: existing?.date || localDate(),
    createdAt: existing?.createdAt || new Date().toISOString(),
    jobId,
    clipIndex,
    video: video || existing?.video || `Clip ${clipIndex + 1}`,
    fileName: fileName || existing?.fileName || `clip-${clipIndex + 1}.mp4`,
    source: source || existing?.source || 'Unknown source',
    status: existing?.status || 'not_posted',
    postedOn: existing?.postedOn || [],
  };
  write([next, ...entries.filter((entry) => entry.id !== id)]);
};

export const recordAuditPost = ({ jobId, clipIndex, platforms }) => {
  if (!jobId || !Number.isInteger(clipIndex)) return;
  const entries = read();
  const id = entryId(jobId, clipIndex);
  const existing = entries.find((entry) => entry.id === id);
  const postedOn = [...new Set([...(existing?.postedOn || []), ...(platforms || [])])];
  const next = {
    id,
    date: existing?.date || localDate(),
    createdAt: existing?.createdAt || new Date().toISOString(),
    jobId,
    clipIndex,
    video: existing?.video || `Clip ${clipIndex + 1}`,
    fileName: existing?.fileName || `clip-${clipIndex + 1}.mp4`,
    source: existing?.source || 'Unknown source',
    status: 'posted',
    postedOn,
  };
  write([next, ...entries.filter((entry) => entry.id !== id)]);
};

export const setAuditPostStatus = (id, posted, postedOn = []) => {
  const entries = read();
  const entry = entries.find((item) => item.id === id);
  if (!entry) return;
  const next = {
    ...entry,
    status: posted ? 'posted' : 'not_posted',
    postedOn: posted ? [...new Set(postedOn)] : [],
  };
  write([next, ...entries.filter((item) => item.id !== id)]);
};

export const importAuditCsv = (text) => {
  const rows = parseCsv(text);
  const headers = rows.shift()?.map((header) => header.trim());
  if (!headers) throw new Error('The CSV file is empty.');

  const column = (name) => headers.indexOf(name);
  const dateIndex = column('Date');
  const titleIndex = column('Title') >= 0 ? column('Title') : column('Video');
  const descriptionIndex = column('Description');
  const fileIndex = column('Video File') >= 0 ? column('Video File') : column('File Name');
  const sourceIndex = column('Source');
  const statusIndex = column('Status');
  const postOnIndex = column('Post On');
  if (dateIndex < 0 || titleIndex < 0 || fileIndex < 0) {
    throw new Error('CSV must include Date, Title or Video, and Video File or File Name.');
  }

  const entries = read();
  const existingById = new Map(entries.map((entry) => [entry.id, entry]));
  const imported = rows.filter((row) => row.length > 1).map((row, index) => {
    const date = row[dateIndex]?.trim();
    const filePath = row[fileIndex]?.trim() || '';
    const fileName = filePath.split(/[\\/]/).pop() || `clip-${index + 1}.mp4`;
    const id = csvEntryId(date, index + 1);
    const existing = existingById.get(id);
    const status = statusIndex >= 0
      ? (row[statusIndex]?.trim().toLowerCase() === 'posted' ? 'posted' : 'not_posted')
      : existing?.status || 'not_posted';
    const postedOn = postOnIndex >= 0
      ? row[postOnIndex]?.split('|').map((item) => item.trim()).filter(Boolean) || []
      : existing?.postedOn || [];
    return {
      id,
      date,
      createdAt: `${date}T12:00:${String(index).padStart(2, '0')}.000Z`,
      jobId: `csv-${date}-${index + 1}`,
      clipIndex: index,
      video: row[titleIndex]?.trim() || `Clip ${index + 1}`,
      description: descriptionIndex >= 0
        ? row[descriptionIndex]?.trim() || ''
        : existing?.description || '',
      fileName,
      source: sourceIndex >= 0
        ? row[sourceIndex]?.trim() || 'Local output'
        : existing?.source || 'Local output',
      status,
      postedOn,
    };
  }).filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date));

  const byId = new Map(existingById);
  for (const entry of imported) byId.set(entry.id, entry);
  write([...byId.values()]);
  return imported.length;
};

export const exportAuditCsv = (date) => {
  const rows = listAuditLogForDate(date);
  const header = ['Date', 'Video', 'Description', 'File Name', 'Source', 'Status', 'Post On'];
  const lines = [header.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push([
      row.date,
      row.video,
      row.description,
      row.fileName,
      row.source,
      row.status,
      (row.postedOn || []).join('|'),
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n');
};
