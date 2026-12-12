import React, { useEffect, useState } from 'react';
import { CalendarDays, ClipboardList, Download, Upload } from 'lucide-react';
import {
  exportAuditCsv,
  importAuditCsv,
  listAuditLogForDate,
  setAuditPostStatus,
  todayAuditDate,
} from '../lib/auditLog';

const PLATFORM_OPTIONS = [
  { id: 'tiktok', label: 'TikTok' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'instagram', label: 'Instagram' },
];

const formatDate = (date) => {
  if (!date) return '';
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

export default function AuditLogTab() {
  const [date, setDate] = useState(todayAuditDate);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [rows, setRows] = useState([]);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    try {
      setRows(listAuditLogForDate(date));
      setError('');
    } catch (e) {
      setError(e.message || 'Could not load the audit log.');
      setRows([]);
    }
  }, [date, refresh]);

  const updateStatus = (row, posted, postedOn) => {
    try {
      setAuditPostStatus(row.id, posted, postedOn);
      setError('');
      setRefresh((value) => value + 1);
    } catch (e) {
      setError(e.message || 'Could not update the audit log.');
    }
  };

  const togglePlatform = (row, platform) => {
    const next = row.postedOn.includes(platform)
      ? row.postedOn.filter((item) => item !== platform)
      : [...row.postedOn, platform];
    updateStatus(row, next.length > 0, next);
  };

  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const count = importAuditCsv(await file.text());
      setError('');
      setRefresh((value) => value + 1);
      setDate(todayAuditDate());
      if (count === 0) setError('No valid audit rows were found in the CSV.');
    } catch (e) {
      setError(e.message || 'Could not import the CSV.');
    } finally {
      setImporting(false);
      event.target.value = '';
    }
  };

  const handleExport = () => {
    try {
      const blob = new Blob([exportAuditCsv(date)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `openshorts-audit-${date}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError('');
    } catch (e) {
      setError(e.message || 'Could not export the CSV.');
    }
  };

  return (
    <div className="h-full overflow-y-auto p-8 max-w-6xl mx-auto animate-fade">
      <p className="eyebrow mb-1.5">08 · AUDIT LOG</p>
      <h1 className="font-display lowercase text-2xl text-ink mb-2">Daily generation log</h1>
      <p className="text-muted text-sm mb-8">
        Videos generated in this browser are saved locally. Publishing updates the row automatically; you can also correct it below.
      </p>

      <div className="flex flex-wrap items-center gap-3 mb-6">
        <label className="flex items-center gap-2 rounded-input border border-rule bg-paper px-3 py-2 text-sm text-ink">
          <CalendarDays size={16} className="text-brass" />
          <span className="lowercase">date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="bg-transparent text-ink outline-none"
          />
        </label>
        <button
          type="button"
          onClick={() => setDate(todayAuditDate())}
          className="btn-ghost px-3 py-2 text-xs"
        >
          today
        </button>
        <label className="btn-ghost px-3 py-2 text-xs cursor-pointer">
          {importing ? 'importing…' : <><Upload size={14} /> import csv</>}
          <input type="file" accept=".csv,text/csv" onChange={handleImport} disabled={importing} className="hidden" />
        </label>
        <button
          type="button"
          onClick={handleExport}
          disabled={rows.length === 0}
          className="btn-ghost px-3 py-2 text-xs"
        >
          <Download size={14} /> export csv
        </button>
      </div>

      {error && <p className="text-danger text-sm mb-4">{error}</p>}

      {rows.length === 0 ? (
        <div className="text-center py-20 text-muted card">
          <ClipboardList size={40} className="mx-auto mb-4" />
          <p className="lowercase">No generated videos for {formatDate(date)}.</p>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-rule text-micro font-mono uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Video</th>
                <th className="px-4 py-3">File name</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Post on</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-rule last:border-b-0 hover:bg-paper3">
                  <td className="px-4 py-3 whitespace-nowrap text-muted">{formatDate(row.date)}</td>
                  <td className="px-4 py-3 text-ink font-medium max-w-[16rem]">
                    <span className="line-clamp-2">{row.video}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted max-w-[14rem] break-all">{row.fileName}</td>
                  <td className="px-4 py-3 text-muted max-w-[14rem] break-all">{row.source}</td>
                  <td className="px-4 py-3">
                    <select
                      value={row.status}
                      onChange={(e) => updateStatus(row, e.target.value === 'posted', row.postedOn)}
                      className="rounded-input border border-rule bg-paper px-2 py-1.5 text-xs text-ink"
                      aria-label={`Status for ${row.video}`}
                    >
                      <option value="not_posted">Not posted</option>
                      <option value="posted">Posted</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {PLATFORM_OPTIONS.map((platform) => (
                        <label key={platform.id} className="flex items-center gap-1 text-xs text-muted">
                          <input
                            type="checkbox"
                            checked={row.postedOn.includes(platform.id)}
                            disabled={row.status !== 'posted'}
                            onChange={() => togglePlatform(row, platform.id)}
                          />
                          {platform.label}
                        </label>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
