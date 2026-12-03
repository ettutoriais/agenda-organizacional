import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  CalendarDays,
  ChevronRight,
  CircleDollarSign,
  Eye,
  EyeOff,
  FileDown,
  PieChart as PieIcon,
  Save,
  Target,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Entries,
  Entry,
  PaymentStatus,
  Shift,
  ThemeMode,
  WEEK_DAYS,
  formatMoney,
  paymentStatusLabel,
  shiftStyle,
  toLocalIso,
  triggerRipple,
} from '../types';
import { useBackHandler } from '../backStack';

type ShiftStat = Shift & { count: number; total: number };

type FinanceViewProps = {
  monthDays: (Date | null)[];
  monthPrefix: string;
  prevMonthPrefix: string;
  monthLabel: string;
  yearNumber: number;
  entries: Entries;
  shifts: Shift[];
  monthTotal: number;
  monthCosts: number;
  prevMonthTotal: number;
  yearTotal: number;
  monthlyGoal: number;
  privacyMode: boolean;
  eventCounts: ShiftStat[];
  theme: ThemeMode;
  todayIso: string;
  onTogglePrivacy: () => void;
  onSaveGoal: (monthPrefix: string, goal: number) => void;
  onUpdateDayValues: (date: string, updatedList: Entry[]) => void;
  onOpenFullDay: (date: string) => void;
};

/** Rolagem vertical suave de dígitos (Odometer) nos totais do Financeiro */
function OdometerMoney({ value, masked }: { value: number; masked: boolean }) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    const startVal = fromRef.current;
    const targetVal = value;
    if (startVal === targetVal) {
      setDisplay(targetVal);
      return;
    }
    const duration = 240;
    const startTime = performance.now();
    let rafId = 0;

    function tick(now: number) {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startVal + (targetVal - startVal) * eased));
      if (progress < 1) rafId = requestAnimationFrame(tick);
      else fromRef.current = targetVal;
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  const formatted = formatMoney(display, masked);

  return (
    <motion.strong
      key={masked ? 'masked' : Math.round(value)}
      initial={{ y: 6, opacity: 0.55 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="tabular-nums odometer-val"
    >
      {formatted}
    </motion.strong>
  );
}

const QUICK_ADD_AMOUNTS = [50, 100, 200, 500];
const PARTICLE_ANGLES = Array.from({ length: 14 }, (_, i) => i * (360 / 14));

export function FinanceView({
  monthDays,
  monthPrefix,
  prevMonthPrefix,
  monthLabel,
  yearNumber,
  entries,
  shifts,
  monthTotal,
  monthCosts,
  prevMonthTotal,
  yearTotal,
  monthlyGoal,
  privacyMode,
  eventCounts,
  theme,
  todayIso,
  onTogglePrivacy,
  onSaveGoal,
  onUpdateDayValues,
  onOpenFullDay,
}: FinanceViewProps) {
  const [activePopup, setActivePopup] = useState<'none' | 'distribution' | 'volume' | 'insights' | 'goal'>('none');
  const [selectedVolumeShift, setSelectedVolumeShift] = useState<ShiftStat | null>(null);
  const [goalInput, setGoalInput] = useState(monthlyGoal ? String(monthlyGoal) : '');
  const [celebrateGoal, setCelebrateGoal] = useState(false);
  const celebratedGoalRef = useRef<string>('');

  // Pop-up dedicado para alterar valores (R$), custos e status de pagamento
  const [valueEditDate, setValueEditDate] = useState<string | null>(null);
  const [valueDrafts, setValueDrafts] = useState<Record<string, { value: string; cost: string; status: PaymentStatus }>>({});

  useBackHandler(Boolean(selectedVolumeShift), () => setSelectedVolumeShift(null));
  useBackHandler(Boolean(valueEditDate), () => setValueEditDate(null));
  useBackHandler(activePopup !== 'none' && !selectedVolumeShift, () => setActivePopup('none'));

  const rowCount = Math.max(5, Math.ceil(monthDays.length / 7));

  const monthNet = monthTotal - monthCosts;
  const goalPct = monthlyGoal > 0 ? Math.min(100, Math.round((monthTotal / monthlyGoal) * 100)) : 0;
  const goalRemaining = Math.max(0, monthlyGoal - monthTotal);

  // Chuva curta de partículas ao atingir 100% da Meta Mensal
  useEffect(() => {
    const key = `${monthPrefix}:${monthlyGoal}`;
    if (monthlyGoal > 0 && monthTotal >= monthlyGoal && celebratedGoalRef.current !== key) {
      celebratedGoalRef.current = key;
      setCelebrateGoal(true);
      const t = window.setTimeout(() => setCelebrateGoal(false), 1500);
      return () => window.clearTimeout(t);
    }
  }, [monthTotal, monthlyGoal, monthPrefix]);

  // Maior valor diário do mês para calcular o Heatmap financeiro
  const maxDayRevenue = useMemo(() => {
    let maxVal = 0;
    monthDays.forEach((d) => {
      if (!d) return;
      const tot = (entries[toLocalIso(d)] ?? []).reduce((s, e) => s + Number(e.value || 0), 0);
      if (tot > maxVal) maxVal = tot;
    });
    return Math.max(1, maxVal);
  }, [monthDays, entries]);

  // Métricas analíticas do mês (#2, #3, #20, #29)
  const analytics = useMemo(() => {
    const monthDayList = Object.entries(entries).filter(([d]) => d.startsWith(monthPrefix));
    let paidSum = 0;
    let pendingSum = 0;
    let depositSum = 0;
    let totalEvents = 0;
    let bestDay = { date: '', total: 0 };

    monthDayList.forEach(([d, list]) => {
      let dayTot = 0;
      list.forEach((e) => {
        totalEvents++;
        const val = Number(e.value || 0);
        dayTot += val;
        if (e.paymentStatus === 'pending') pendingSum += val;
        else if (e.paymentStatus === 'deposit') depositSum += val;
        else paidSum += val;
      });
      if (dayTot > bestDay.total) bestDay = { date: d, total: dayTot };
    });

    const totalDaysInMonth = monthDays.filter(Boolean).length;
    const workedDays = monthDayList.length;
    const freeDays = Math.max(0, totalDaysInMonth - workedDays);
    const avgPerEvent = totalEvents > 0 ? Math.round(monthTotal / totalEvents) : 0;
    const avgPerWorkedDay = workedDays > 0 ? Math.round(monthTotal / workedDays) : 0;
    const momDeltaPct =
      prevMonthTotal > 0
        ? Math.round(((monthTotal - prevMonthTotal) / prevMonthTotal) * 100)
        : monthTotal > 0
        ? 100
        : 0;

    return {
      paidSum,
      pendingSum,
      depositSum,
      totalEvents,
      bestDay,
      workedDays,
      freeDays,
      avgPerEvent,
      avgPerWorkedDay,
      momDeltaPct,
    };
  }, [entries, monthPrefix, monthDays, monthTotal, prevMonthTotal]);

  const chartData = useMemo(
    () =>
      eventCounts.map((shift) => ({
        id: shift.id,
        name: shift.short,
        fullName: shift.name,
        ganhos: shift.total,
        count: shift.count,
        fill: shift.color,
      })),
    [eventCounts]
  );

  const sumTotals = Math.max(1, eventCounts.reduce((acc, s) => acc + s.total, 0));
  const hasPieData = chartData.some((item) => item.ganhos > 0);
  const gridStroke = theme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(148,163,184,0.28)';
  const tickColor = theme === 'dark' ? '#CBD5E1' : '#5A6270';

  const tooltipStyle =
    theme === 'dark'
      ? {
          backgroundColor: 'rgba(16, 20, 29, 0.96)',
          border: '1px solid rgba(255,255,255,0.22)',
          borderRadius: '12px',
          color: '#F4F7FB',
          fontSize: '12px',
        }
      : {
          backgroundColor: 'rgba(255, 255, 255, 0.96)',
          border: '1px solid rgba(255,255,255,0.95)',
          borderRadius: '12px',
          color: '#181C23',
          fontSize: '12px',
        };

  const shiftMonthEvents = useMemo<{ date: string; entry: Entry }[]>(() => {
    if (!selectedVolumeShift) return [];
    const list: { date: string; entry: Entry }[] = [];
    Object.entries(entries)
      .filter(([dateKey]) => dateKey.startsWith(monthPrefix))
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([dateKey, dayList]) => {
        dayList.forEach((entry) => {
          if (entry.shiftId === selectedVolumeShift.id) list.push({ date: dateKey, entry });
        });
      });
    return list;
  }, [selectedVolumeShift, entries, monthPrefix]);

  function openValueEditorForDate(dateKey: string) {
    const dayList = entries[dateKey] ?? [];
    const initial: Record<string, { value: string; cost: string; status: PaymentStatus }> = {};
    dayList.forEach((e) => {
      initial[e.id] = {
        value: e.value ? String(e.value) : '',
        cost: e.cost ? String(e.cost) : '',
        status: e.paymentStatus ?? 'paid',
      };
    });
    setValueDrafts(initial);
    setValueEditDate(dateKey);
  }

  const editingDayEntries = valueEditDate ? entries[valueEditDate] ?? [] : [];
  const editingDayLabel = valueEditDate
    ? new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date(`${valueEditDate}T12:00:00`))
    : '';

  const editingLiveTotal = editingDayEntries.reduce(
    (sum, e) => sum + Math.max(0, Number(valueDrafts[e.id]?.value || 0)),
    0
  );

  function saveValueChanges() {
    if (!valueEditDate) return;
    const updated = editingDayEntries.map((entry) => {
      const d = valueDrafts[entry.id];
      return {
        ...entry,
        value: Math.max(0, Number(d?.value || 0)),
        cost: Math.max(0, Number(d?.cost || 0)),
        paymentStatus: d?.status ?? entry.paymentStatus ?? 'paid',
      };
    });
    onUpdateDayValues(valueEditDate, updated);
    setValueEditDate(null);
  }

  /** Gera Relatório Mensal limpo pronto para Salvar em PDF / Impressão (#16) */
  function openPrintablePdfReport() {
    const rows: string[] = [];
    Object.entries(entries)
      .filter(([d]) => d.startsWith(monthPrefix))
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([dateIso, list]) => {
        const [, m, d] = dateIso.split('-');
        list.forEach((e) => {
          const shift = shifts.find((s) => s.id === e.shiftId);
          const net = Number(e.value || 0) - Number(e.cost || 0);
          rows.push(
            `<tr>
              <td>${d}/${m}</td>
              <td>${shift?.name ?? 'Turno'} (${e.eventTime || shift?.start || ''})</td>
              <td>${(e.title || shift?.name || '').replace(/</g, '&lt;')}</td>
              <td>${paymentStatusLabel(e.paymentStatus)}</td>
              <td style="text-align:right">${formatMoney(e.value)}</td>
              <td style="text-align:right">${formatMoney(e.cost || 0)}</td>
              <td style="text-align:right;font-weight:700">${formatMoney(net)}</td>
            </tr>`
          );
        });
      });

    const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"/>
<title>Relatório ${monthLabel} ${yearNumber} — Smart Agenda</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif;color:#181c23;padding:28px;max-width:860px;margin:auto}
  h1{margin:0;font-size:22px;color:#3E501C}
  p.sub{margin:4px 0 18px;color:#64748b;font-size:13px}
  .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:20px}
  .c{border:1px solid #cbd5e1;border-radius:12px;padding:12px;background:#f8fafc}
  .c small{display:block;font-size:11px;color:#64748b;text-transform:uppercase}
  .c strong{display:block;font-size:18px;margin-top:4px;color:#0f172a}
  table{width:100%;border-collapse:collapse;font-size:12.5px}
  th,td{border-bottom:1px solid #e2e8f0;padding:8px 6px;text-align:left}
  th{background:#f1f5f9;font-size:11px;text-transform:uppercase;color:#475569}
  @media print{body{padding:0}}
</style></head><body>
<h1>Relatório Financeiro — ${monthLabel} ${yearNumber}</h1>
<p class="sub">Smart Agenda · by: ET Tutoriais</p>
<div class="cards">
  <div class="c"><small>Bruto no Mês</small><strong>${formatMoney(monthTotal)}</strong></div>
  <div class="c"><small>Custos</small><strong>${formatMoney(monthCosts)}</strong></div>
  <div class="c"><small>Lucro Líquido</small><strong>${formatMoney(monthNet)}</strong></div>
  <div class="c"><small>Pago / A Receber</small><strong>${formatMoney(analytics.paidSum)} / ${formatMoney(analytics.pendingSum + analytics.depositSum)}</strong></div>
</div>
<table>
  <thead><tr><th>Data</th><th>Turno</th><th>Evento</th><th>Status</th><th style="text-align:right">Bruto</th><th style="text-align:right">Custo</th><th style="text-align:right">Líquido</th></tr></thead>
  <tbody>${rows.length ? rows.join('') : '<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:24px">Nenhum lançamento neste mês.</td></tr>'}</tbody>
</table>
<script>window.onload=function(){window.print();}</script>
</body></html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank');
    if (!win) {
      const a = document.createElement('a');
      a.href = url;
      a.download = `relatorio-${monthPrefix}.html`;
      a.click();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  const grossPlusCost = Math.max(1, monthTotal + monthCosts);
  const grossBarPct = Math.round((monthTotal / grossPlusCost) * 100);
  const ringCircumference = 2 * Math.PI * 16;
  const ringDashOffset = ringCircumference * (1 - goalPct / 100);

  return (
    <>
      <div className="finance-page zero-scroll-pane">
        {/* Cartões principais + Anel de Meta Mensal + Botão Olho Privacidade */}
        <section className="stat-grid compact">
          <div className="stat-card glass-panel featured">
            {celebrateGoal && (
              <div className="goal-particles" aria-hidden="true">
                {PARTICLE_ANGLES.map((deg, idx) => (
                  <span
                    key={idx}
                    className="goal-particle"
                    style={{
                      transform: `rotate(${deg}deg)`,
                      background: idx % 2 === 0 ? '#D2EC9C' : '#FACC15',
                    }}
                  />
                ))}
              </div>
            )}
            <div className="stat-card-head">
              <span>
                <CircleDollarSign size={14} /> {monthLabel}
              </span>
              <div className="stat-head-actions">
                <button
                  type="button"
                  className="mini-eye-btn"
                  onClick={onTogglePrivacy}
                  aria-label={privacyMode ? 'Mostrar valores' : 'Ocultar valores'}
                  title="Modo privacidade"
                >
                  {privacyMode ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
                <button
                  type="button"
                  className="goal-ring-btn"
                  onClick={() => {
                    setGoalInput(monthlyGoal ? String(monthlyGoal) : '');
                    setActivePopup('goal');
                  }}
                  title="Definir Meta Mensal"
                >
                  <svg width="36" height="36" viewBox="0 0 40 40">
                    <circle cx="20" cy="20" r="16" className="goal-ring-bg" />
                    <motion.circle
                      cx="20"
                      cy="20"
                      r="16"
                      className="goal-ring-fg"
                      strokeDasharray={ringCircumference}
                      initial={{ strokeDashoffset: ringCircumference }}
                      animate={{ strokeDashoffset: ringDashOffset }}
                      transition={{ duration: 0.28, ease: 'easeOut' }}
                    />
                  </svg>
                  <span className="goal-ring-pct tabular-nums">
                    {monthlyGoal > 0 ? `${goalPct}%` : 'Meta'}
                  </span>
                </button>
              </div>
            </div>
            <OdometerMoney value={monthTotal} masked={privacyMode} />
            <div className="net-split-wrap">
              <div className="net-split-bar">
                <span className="nsb-gross" style={{ width: `${grossBarPct}%` }} />
                {monthCosts > 0 && <span className="nsb-cost" style={{ width: `${100 - grossBarPct}%` }} />}
              </div>
              <small className="tabular-nums">
                Líq: {formatMoney(monthNet, privacyMode)}
                {analytics.pendingSum + analytics.depositSum > 0 &&
                  ` · Pend: ${formatMoney(analytics.pendingSum + analytics.depositSum, privacyMode)}`}
              </small>
            </div>
          </div>

          <div className="stat-card glass-panel">
            <div className="stat-card-head">
              <span>
                <Wallet size={14} /> Em {yearNumber}
              </span>
              <button
                type="button"
                className="mini-insights-pill"
                onClick={() => setActivePopup('insights')}
                title="Resumo analítico e PDF"
              >
                <TrendingUp size={11} /> Resumo
              </button>
            </div>
            <OdometerMoney value={yearTotal} masked={privacyMode} />
            <small className="tabular-nums">
              {analytics.workedDays}d trab. · {analytics.freeDays}d livres
            </small>
          </div>
        </section>

        {/* Botões Pop-up Gráficos (ZERO rolagem na aba Financeiro) */}
        <div className="finance-popup-triggers">
          <button
            type="button"
            className="glass-panel finance-trigger-btn"
            onClick={(e) => {
              triggerRipple(e);
              setActivePopup('distribution');
            }}
          >
            <span className="trigger-icon">
              <PieIcon size={15} />
            </span>
            <div>
              <strong>Distribuição</strong>
              <small>Ganhos por turno</small>
            </div>
            <ChevronRight size={14} />
          </button>

          <button
            type="button"
            className="glass-panel finance-trigger-btn"
            onClick={(e) => {
              triggerRipple(e);
              setActivePopup('volume');
            }}
          >
            <span className="trigger-icon">
              <BarChart3 size={15} />
            </span>
            <div>
              <strong>Volume</strong>
              <small>Eventos por turno</small>
            </div>
            <ChevronRight size={14} />
          </button>
        </div>

        {/* Calendário Financeiro com Heatmap proporcional ao valor diário */}
        <section className="glass-panel finance-calendar fit-calendar-card">
          <div className="week-row compact">
            {WEEK_DAYS.map((day, idx) => (
              <span key={day} className={idx === 0 || idx === 6 ? 'wk-end' : ''}>
                {day}
              </span>
            ))}
          </div>
          <div
            className="calendar-grid finance-grid fit-grid"
            style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` }}
          >
            {monthDays.map((date, i) => {
              const key = date ? toLocalIso(date) : '';
              const list = entries[key] ?? [];
              const total = list.reduce((a, e) => a + Number(e.value || 0), 0);
              const isToday = Boolean(date) && key === todayIso;
              const isWeekend = i % 7 === 0 || i % 7 === 6;
              const heatRatio = total > 0 ? Math.min(1, total / maxDayRevenue) : 0;
              const heatAlpha = heatRatio > 0 ? (0.08 + heatRatio * 0.24).toFixed(2) : '0';

              return (
                <button
                  type="button"
                  key={`${key}-${i}`}
                  className={`day-cell fit-cell ${!date ? 'empty' : ''} ${isToday ? 'today' : ''} ${
                    isWeekend && date ? 'weekend' : ''
                  }`}
                  style={
                    heatRatio > 0
                      ? { backgroundColor: `rgba(var(--accent-rgb), ${heatAlpha})` }
                      : undefined
                  }
                  disabled={!date}
                  onClick={(e) => {
                    if (!date) return;
                    triggerRipple(e);
                    openValueEditorForDate(key);
                  }}
                >
                  <div className="day-number tabular-nums">{date?.getDate()}</div>
                  {total > 0 && (
                    <strong className="day-value tabular-nums">
                      {formatMoney(total, privacyMode)}
                    </strong>
                  )}
                  {date && list.length > 0 && (
                    <span className="finance-lines tabular-nums">
                      {list.length} {list.length === 1 ? 'ev.' : 'evs.'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Pop-up Ajuste Rápido de Valor com botões +50, +100, +200, +500 + Status + Custos */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {valueEditDate && (
              <motion.div
                className="popup-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                onClick={() => setValueEditDate(null)}
              >
                <motion.div
                  className="glass-popup value-edit-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 10 }}
                  transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">AJUSTE RÁPIDO DE VALOR</span>
                      <h3 style={{ textTransform: 'capitalize' }}>{editingDayLabel}</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setValueEditDate(null)}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  {editingDayEntries.length > 0 ? (
                    <>
                      <div className="day-total" style={{ margin: '10px 0 8px' }}>
                        <span>Total atualizado do dia</span>
                        <strong className="tabular-nums">
                          {formatMoney(editingLiveTotal, privacyMode)}
                        </strong>
                      </div>

                      <div className="value-edit-list">
                        {editingDayEntries.map((entry) => {
                          const shift = shifts.find((s) => s.id === entry.shiftId);
                          const color = shift?.color ?? '#759F8C';
                          const draftItem = valueDrafts[entry.id] ?? {
                            value: '',
                            cost: '',
                            status: 'paid' as PaymentStatus,
                          };
                          return (
                            <div
                              key={entry.id}
                              className="value-edit-card"
                              style={shiftStyle(color, theme)}
                            >
                              <div className="value-edit-top">
                                <span className="slot-color" />
                                <div className="value-edit-meta">
                                  <span className="value-edit-shift">
                                    {shift?.name ?? 'Turno'} · {entry.eventTime || shift?.start}
                                  </span>
                                  <strong>{entry.title || shift?.name || 'Evento'}</strong>
                                </div>
                                <div className="value-edit-input-wrap">
                                  <span className="currency-prefix">R$</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    className="tabular-nums value-only-input"
                                    value={draftItem.value}
                                    onChange={(e) =>
                                      setValueDrafts((prev) => ({
                                        ...prev,
                                        [entry.id]: { ...draftItem, value: e.target.value },
                                      }))
                                    }
                                    placeholder="0"
                                  />
                                </div>
                              </div>

                              {/* Botões de soma rápida (+50, +100, +200, +500) */}
                              <div className="quick-add-row tabular-nums">
                                {QUICK_ADD_AMOUNTS.map((amt) => (
                                  <button
                                    type="button"
                                    key={amt}
                                    className="quick-add-btn"
                                    onClick={() => {
                                      const curr = Number(draftItem.value || 0);
                                      setValueDrafts((prev) => ({
                                        ...prev,
                                        [entry.id]: { ...draftItem, value: String(curr + amt) },
                                      }));
                                    }}
                                  >
                                    +{amt}
                                  </button>
                                ))}
                              </div>

                              <div className="value-edit-bottom">
                                <div className="pay-status-segment">
                                  {(['paid', 'pending', 'deposit'] as PaymentStatus[]).map((st) => (
                                    <button
                                      type="button"
                                      key={st}
                                      className={`pay-seg-btn ${
                                        draftItem.status === st ? `active status-${st}` : ''
                                      }`}
                                      onClick={() =>
                                        setValueDrafts((prev) => ({
                                          ...prev,
                                          [entry.id]: { ...draftItem, status: st },
                                        }))
                                      }
                                    >
                                      {st === 'paid' ? 'Pago' : st === 'pending' ? 'Pend.' : 'Sinal'}
                                    </button>
                                  ))}
                                </div>
                                <div className="mini-cost-wrap">
                                  <span>Custo</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    className="tabular-nums"
                                    value={draftItem.cost}
                                    onChange={(e) =>
                                      setValueDrafts((prev) => ({
                                        ...prev,
                                        [entry.id]: { ...draftItem, cost: e.target.value },
                                      }))
                                    }
                                    placeholder="0"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <footer className="modal-footer sticky-footer">
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => setValueEditDate(null)}
                        >
                          Cancelar
                        </button>
                        <button type="button" className="primary-button" onClick={saveValueChanges}>
                          <Save size={15} /> Salvar valor
                        </button>
                      </footer>
                    </>
                  ) : (
                    <>
                      <div className="empty-preview illustrated" style={{ marginTop: 12 }}>
                        <CalendarDays size={19} />
                        <strong>Nenhum evento cadastrado neste dia</strong>
                        <span>Adicione um evento para lançar valores aqui.</span>
                      </div>
                      <footer className="modal-footer sticky-footer">
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => setValueEditDate(null)}
                        >
                          Fechar
                        </button>
                        <button
                          type="button"
                          className="primary-button"
                          onClick={() => {
                            const target = valueEditDate;
                            setValueEditDate(null);
                            if (target) onOpenFullDay(target);
                          }}
                        >
                          Abrir dia
                        </button>
                      </footer>
                    </>
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Meta Financeira Mensal (#4) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {activePopup === 'goal' && (
              <motion.div
                className="popup-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setActivePopup('none')}
              >
                <motion.div
                  className="glass-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">META MENSAL · {monthLabel.toUpperCase()}</span>
                      <h3>Objetivo de faturamento</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setActivePopup('none')}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  {monthlyGoal > 0 && (
                    <div className="day-total" style={{ margin: '10px 0 8px' }}>
                      <span>
                        {goalRemaining > 0
                          ? `Faltam ${formatMoney(goalRemaining, privacyMode)}`
                          : 'Meta 100% batida!'}
                      </span>
                      <strong className="tabular-nums">{goalPct}%</strong>
                    </div>
                  )}

                  <label style={{ marginTop: 8 }}>
                    Valor da meta para {monthLabel} (R$)
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="tabular-nums"
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value)}
                      placeholder="Ex: 5000"
                      autoFocus
                    />
                  </label>

                  <footer className="modal-footer sticky-footer">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setActivePopup('none')}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => {
                        onSaveGoal(monthPrefix, Math.max(0, Number(goalInput || 0)));
                        setActivePopup('none');
                      }}
                    >
                      <Target size={15} /> Salvar meta
                    </button>
                  </footer>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Resumo Analítico + Comparativo Mês Anterior + PDF (#16, #20, #29) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {activePopup === 'insights' && (
              <motion.div
                className="popup-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setActivePopup('none')}
              >
                <motion.div
                  className="glass-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">ANÁLISE · {monthLabel.toUpperCase()}</span>
                      <h3>Desempenho Financeiro</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setActivePopup('none')}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  <div className="insights-grid tabular-nums">
                    <div className="insight-tile">
                      <small>vs. Mês Anterior ({prevMonthPrefix})</small>
                      <strong className={analytics.momDeltaPct >= 0 ? 'pos' : 'neg'}>
                        {analytics.momDeltaPct >= 0 ? '+' : ''}
                        {analytics.momDeltaPct}%
                      </strong>
                      <span>Anterior: {formatMoney(prevMonthTotal, privacyMode)}</span>
                    </div>
                    <div className="insight-tile">
                      <small>Ticket Médio</small>
                      <strong>{formatMoney(analytics.avgPerEvent, privacyMode)}</strong>
                      <span>{analytics.totalEvents} eventos no mês</span>
                    </div>
                    <div className="insight-tile">
                      <small>Recebido (Pago)</small>
                      <strong className="pos">{formatMoney(analytics.paidSum, privacyMode)}</strong>
                      <span>
                        A receber: {formatMoney(analytics.pendingSum + analytics.depositSum, privacyMode)}
                      </span>
                    </div>
                    <div className="insight-tile">
                      <small>Dias Trabalhados / Livres</small>
                      <strong>
                        {analytics.workedDays}d / {analytics.freeDays}d
                      </strong>
                      <span>Média/dia: {formatMoney(analytics.avgPerWorkedDay, privacyMode)}</span>
                    </div>
                    <div className="insight-tile wide">
                      <small>Balanço Líquido & Melhor Dia</small>
                      <div className="insight-wide-row">
                        <span>
                          Lucro Líquido: <b>{formatMoney(monthNet, privacyMode)}</b> (Custos:{' '}
                          {formatMoney(monthCosts, privacyMode)})
                        </span>
                        {analytics.bestDay.total > 0 && (
                          <span>
                            Recorde: {analytics.bestDay.date.slice(8, 10)}/{analytics.bestDay.date.slice(5, 7)} (
                            {formatMoney(analytics.bestDay.total, privacyMode)})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <footer className="modal-footer sticky-footer">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setActivePopup('none')}
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={openPrintablePdfReport}
                    >
                      <FileDown size={15} /> Relatório PDF
                    </button>
                  </footer>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Distribuição por turno (cascata rápida 25ms) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {activePopup === 'distribution' && (
              <motion.div
                className="popup-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.13 }}
                onClick={() => setActivePopup('none')}
              >
                <motion.div
                  className="glass-popup finance-chart-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 8 }}
                  transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">DISTRIBUIÇÃO · {monthLabel.toUpperCase()}</span>
                      <h3>Ganhos por turno</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setActivePopup('none')}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  <div className="donut-popup-stage">
                    {hasPieData ? (
                      <ResponsiveContainer width="100%" height={148}>
                        <PieChart>
                          <Pie
                            data={chartData}
                            dataKey="ganhos"
                            nameKey="fullName"
                            innerRadius={42}
                            outerRadius={66}
                            paddingAngle={4}
                            isAnimationActive={true}
                            animationBegin={0}
                            animationDuration={220}
                            animationEasing="ease-out"
                          >
                            {chartData.map((item) => (
                              <Cell key={item.id} fill={item.fill} stroke="none" />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={tooltipStyle}
                            itemStyle={{ color: theme === 'dark' ? '#F4F7FB' : '#181C23' }}
                            formatter={(value: unknown) => formatMoney(Number(value ?? 0), privacyMode)}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="empty-chart">Sem valores registrados neste mês</div>
                    )}
                  </div>

                  <div className="glass-progress-list">
                    {eventCounts.map((shift, idx) => {
                      const pct = hasPieData ? Math.round((shift.total / sumTotals) * 100) : 0;
                      return (
                        <div key={shift.id} className="glass-progress-item">
                          <div className="glass-progress-top">
                            <span className="gp-name">
                              <i style={{ background: shift.color }} />
                              {shift.name}
                            </span>
                            <span className="gp-val tabular-nums">
                              <strong>{formatMoney(shift.total, privacyMode)}</strong> · {pct}%
                            </span>
                          </div>
                          <div className="gp-track">
                            <motion.div
                              className="gp-fill"
                              style={{ background: shift.color }}
                              initial={{ width: 0 }}
                              animate={{ width: `${pct}%` }}
                              transition={{ delay: idx * 0.025, duration: 0.24, ease: 'easeOut' }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Volume de eventos */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {activePopup === 'volume' && (
              <motion.div
                className="popup-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.13 }}
                onClick={() => setActivePopup('none')}
              >
                <motion.div
                  className="glass-popup finance-chart-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 8 }}
                  transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">VOLUME · {monthLabel.toUpperCase()}</span>
                      <h3>Eventos por turno</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setActivePopup('none')}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  <ResponsiveContainer width="100%" height={152}>
                    <BarChart data={eventCounts} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={gridStroke} />
                      <XAxis dataKey="short" axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} />
                      <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: tickColor, fontSize: 11 }} />
                      <Bar
                        dataKey="count"
                        name="Eventos"
                        radius={[8, 8, 3, 3]}
                        isAnimationActive={true}
                        animationBegin={0}
                        animationDuration={220}
                        animationEasing="ease-out"
                        onClick={(data) => {
                          const found = eventCounts.find((s) => s.id === data.id);
                          if (found) setSelectedVolumeShift(found);
                        }}
                        style={{ cursor: 'pointer' }}
                      >
                        {eventCounts.map((shift) => (
                          <Cell key={shift.id} fill={shift.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>

                  <p className="popup-subtitle" style={{ marginTop: 6 }}>
                    Toque em qualquer turno para abrir o pop-up com os eventos:
                  </p>

                  <div className="volume-shift-chips">
                    {eventCounts.map((shift) => (
                      <button
                        type="button"
                        key={shift.id}
                        className="volume-shift-chip"
                        style={shiftStyle(shift.color, theme)}
                        onClick={() => setSelectedVolumeShift(shift)}
                      >
                        <span className="vsc-dot" style={{ background: shift.color }} />
                        <strong>{shift.name}</strong>
                        <span className="vsc-count tabular-nums">
                          {shift.count} {shift.count === 1 ? 'evento' : 'eventos'}
                        </span>
                      </button>
                    ))}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Pop-up Detalhe do turno clicado no Volume */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {selectedVolumeShift && (
              <motion.div
                className="popup-backdrop z-top"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.13 }}
                onClick={() => setSelectedVolumeShift(null)}
              >
                <motion.div
                  className="glass-popup volume-detail-popup glass-panel"
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 8 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <header className="popup-header">
                    <div>
                      <span className="eyebrow">
                        {monthLabel.toUpperCase()} · {selectedVolumeShift.name.toUpperCase()}
                      </span>
                      <h3 className="tabular-nums">
                        {shiftMonthEvents.length}{' '}
                        {shiftMonthEvents.length === 1 ? 'evento registrado' : 'eventos registrados'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setSelectedVolumeShift(null)}
                    >
                      <X size={19} />
                    </button>
                  </header>

                  <div className="volume-detail-list">
                    {shiftMonthEvents.length > 0 ? (
                      shiftMonthEvents.map(({ date, entry }) => {
                        const [, m, d] = date.split('-');
                        return (
                          <button
                            type="button"
                            key={`${date}-${entry.id}`}
                            className="volume-event-row"
                            style={shiftStyle(selectedVolumeShift.color, theme)}
                            onClick={() => {
                              setSelectedVolumeShift(null);
                              setActivePopup('none');
                              openValueEditorForDate(date);
                            }}
                          >
                            <span className="ver-date tabular-nums">
                              {d}/{m}
                            </span>
                            <div className="ver-info">
                              <strong>{entry.title || selectedVolumeShift.name}</strong>
                              <small className="tabular-nums">
                                {entry.eventTime || selectedVolumeShift.start}
                              </small>
                            </div>
                            <b className="ver-val tabular-nums">
                              {formatMoney(entry.value, privacyMode)}
                            </b>
                          </button>
                        );
                      })
                    ) : (
                      <div className="empty-chart">
                        Nenhum evento no turno {selectedVolumeShift.name} em {monthLabel}.
                      </div>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
