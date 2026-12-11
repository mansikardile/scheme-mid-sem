import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  FileText,
  Bell,
  Search,
  ExternalLink,
  Download,
  RefreshCw,
  Calendar,
  Building2,
  CheckCircle2,
  Sparkles,
  Bookmark,
} from 'lucide-react';
import initialGrs from '../data/mahadbtGrs.json';
import initialSyncMeta from '../data/mahadbtSyncMeta.json';

export interface GrNotificationItem {
  id: string;
  schemeTitle: string;
  department: string;
  portal: string;
  title: string;
  date: string;
  pdfUrl: string;
}

interface SyncMeta {
  lastSyncedAt: string | null;
  nextSyncAfter?: string;
  totalCount: number;
  totalGrCount?: number;
  portalCounts: Record<string, number>;
}

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  savedSchemesCount?: number;
  onNavigateSaved?: () => void;
}

const PORTAL_LABELS: Record<string, string> = {
  'college-student': 'College Student',
  'school-student': 'School Student',
  others: 'Others / Citizen',
  farmer: 'Farmer',
};

const formatDateTime = (iso?: string | null) => {
  if (!iso) return 'Not synced yet';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
};

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  savedSchemesCount = 0,
  onNavigateSaved,
}) => {
  const [activeTab, setActiveTab] = useState<'grs' | 'alerts'>('grs');
  const [grs, setGrs] = useState<GrNotificationItem[]>(
    (initialGrs as GrNotificationItem[]) || []
  );
  const [meta, setMeta] = useState<SyncMeta>(initialSyncMeta as SyncMeta);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPortal, setSelectedPortal] = useState<string>('all');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    let cancelled = false;
    setLoading(true);
    fetch('/api/schemes/gr-notifications')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          if (Array.isArray(data.grs) && data.grs.length > 0) {
            setGrs(data.grs);
          }
          if (data.meta) {
            setMeta(data.meta);
          }
        }
      })
      .catch(() => {
        // Fallback silently to bundled JSON
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen]);

  const portals = useMemo(() => {
    const set = new Set<string>();
    grs.forEach((g) => {
      if (g.portal) set.add(g.portal);
    });
    return Array.from(set);
  }, [grs]);

  const filteredGrs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return grs.filter((item) => {
      if (selectedPortal !== 'all' && item.portal !== selectedPortal) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.schemeTitle.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q) ||
        item.date.toLowerCase().includes(q)
      );
    });
  }, [grs, searchQuery, selectedPortal]);

  if (!isOpen) return null;

  return (
    <div
      data-lenis-prevent
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl h-[85vh] max-h-[85dvh] flex flex-col rounded-2xl bg-white dark:bg-[#0c1220] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-orange-50/80 via-white to-emerald-50/70 dark:from-slate-900 dark:via-[#0c1220] dark:to-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-emerald-600 text-white flex items-center justify-center shadow-md shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                  GR Notifications &amp; Scheme Updates
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  {grs.length} Official GRs
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Official MahaDBT शासन निर्णय (GR PDFs), portal updates &amp; 7-day sync status
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close notifications"
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="shrink-0 flex items-center gap-2 px-4 sm:px-6 pt-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
          <button
            onClick={() => setActiveTab('grs')}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
              activeTab === 'grs'
                ? 'border-orange-500 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Official GRs (शासन निर्णय)</span>
            <span className="px-1.5 py-0.5 text-[10px] rounded-md bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300">
              {grs.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('alerts')}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
              activeTab === 'alerts'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Scheme Alerts &amp; Sync</span>
          </button>
        </div>

        {/* Content */}
        <div
          data-lenis-prevent
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-6 space-y-4"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {activeTab === 'grs' ? (
            <>
              {/* Search & Filter */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search GR title, scheme name, department, or date..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                  />
                </div>
                <select
                  value={selectedPortal}
                  onChange={(e) => setSelectedPortal(e.target.value)}
                  className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                >
                  <option value="all">All Portals ({grs.length})</option>
                  {portals.map((p) => (
                    <option key={p} value={p}>
                      {PORTAL_LABELS[p] || p}
                    </option>
                  ))}
                </select>
              </div>

              {loading && (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Checking for latest GR notifications...</span>
                </div>
              )}

              {filteredGrs.length === 0 ? (
                <div className="text-center py-10 text-slate-500 dark:text-slate-400 text-sm">
                  No Government Resolutions matched your search.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredGrs.map((gr) => (
                    <div
                      key={gr.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 sm:p-4 hover:border-orange-300 dark:hover:border-orange-700/60 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                              <Calendar className="w-3 h-3" />
                              {gr.date || 'Official GR'}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {PORTAL_LABELS[gr.portal] || gr.portal}
                            </span>
                          </div>

                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                            {gr.title}
                          </h3>

                          <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                            Scheme: {gr.schemeTitle}
                          </p>

                          {gr.department && (
                            <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <Building2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{gr.department}</span>
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={gr.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>View PDF</span>
                          </a>
                          <a
                            href={gr.pdfUrl}
                            download
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            title="Download GR PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              {/* Sync Status Card */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm">
                    <h3 className="font-bold text-slate-900 dark:text-white">
                      MahaDBT2 &amp; Portal Auto-Sync Active (7-Day Cycle)
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Last synced: <strong>{formatDateTime(meta?.lastSyncedAt)}</strong>
                      {meta?.nextSyncAfter && (
                        <>
                          {' '}
                          • Next scheduled refresh:{' '}
                          <strong>{formatDateTime(meta.nextSyncAfter)}</strong>
                        </>
                      )}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Total live MahaDBT2 schemes synced:{' '}
                      <strong>{meta?.totalCount || 0}</strong> • Official GR PDFs indexed:{' '}
                      <strong>{grs.length}</strong>
                    </p>
                  </div>
                </div>
              </div>

              {/* Saved Schemes Reminder Notice */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Bookmark className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Saved Schemes &amp; Email / Calendar Alerts
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      You currently have <strong>{savedSchemesCount}</strong> saved{' '}
                      {savedSchemesCount === 1 ? 'scheme' : 'schemes'}. Saving a scheme
                      triggers an email alert and lets you add a phone calendar (.ics) reminder.
                    </p>
                  </div>
                </div>
                {onNavigateSaved && (
                  <button
                    onClick={() => {
                      onClose();
                      onNavigateSaved();
                    }}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 transition-opacity shrink-0"
                  >
                    Open Saved Schemes
                  </button>
                )}
              </div>

              {/* Recent GR Highlights */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                  Latest 5 Government Resolutions
                </h4>
                <div className="space-y-2">
                  {grs.slice(0, 5).map((gr) => (
                    <a
                      key={gr.id}
                      href={gr.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-orange-300 dark:hover:border-orange-700 bg-white dark:bg-slate-900 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {gr.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {gr.date} • {gr.schemeTitle}
                        </p>
                      </div>
                      <ExternalLink className="w-4 h-4 text-orange-500 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Source & Disclaimer Footer */}
          <div className="rounded-xl border border-amber-200/80 dark:border-amber-500/20 bg-amber-50/60 dark:bg-amber-950/20 px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong className="text-amber-800 dark:text-amber-300">Source &amp; Disclaimer:</strong>{' '}
            Official GR PDFs are indexed directly from{' '}
            <a
              href="https://mahadbt2.maharashtra.gov.in"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-orange-600 dark:hover:text-orange-400"
            >
              mahadbt2.maharashtra.gov.in
            </a>
            . Always verify the latest executed GR and portal deadlines before submitting an application.
          </div>
        </div>
      </div>
    </div>
  );
};
