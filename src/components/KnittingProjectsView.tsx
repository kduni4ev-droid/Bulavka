import { useState } from 'react';
import { Plus, Minus, Trash2, CheckCircle2, Circle, ExternalLink } from 'lucide-react';
import { DEFAULT_KNITTING_STEPS } from '../data/knittingData';
import type { KnittingCraft, KnittingProject, YarnStashItem } from '../types/knitting';

interface KnittingProjectsViewProps {
  projects: KnittingProject[];
  setProjects: React.Dispatch<React.SetStateAction<KnittingProject[]>>;
  yarnStash: YarnStashItem[];
  setYarnStash: React.Dispatch<React.SetStateAction<YarnStashItem[]>>;
}

export function KnittingProjectsView({
  projects,
  setProjects,
  yarnStash,
  setYarnStash,
}: KnittingProjectsViewProps) {
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [craft, setCraft] = useState<KnittingCraft>('knitting');
  const [needleMm, setNeedleMm] = useState('4');
  const [notes, setNotes] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const proj: KnittingProject = {
      id: `kproj-${Date.now()}`,
      title: title.trim(),
      craft,
      needleMm: parseFloat(needleMm) || 4,
      currentRow: 0,
      repeatRow: 0,
      repeatLength: 8,
      status: 'in_progress',
      notes: notes.trim(),
      steps: DEFAULT_KNITTING_STEPS.map((st, idx) => ({
        id: `ks-${Date.now()}-${idx}`,
        title: st,
        done: false,
      })),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setProjects((prev) => [proj, ...prev]);
    setTitle('');
    setNotes('');
    setShowNew(false);
  };

  const bumpRow = (id: string, delta: 1 | -1) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, currentRow: Math.max(0, p.currentRow + delta) } : p
      )
    );
  };

  const toggleStep = (projId: string, stepId: string) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projId
          ? {
              ...p,
              steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)),
            }
          : p
      )
    );
  };

  const deductYarn = (proj: KnittingProject, skeinsUsed: number) => {
    if (!proj.yarnStashId || skeinsUsed <= 0) return;
    setYarnStash((prev) =>
      prev.map((y) =>
        y.id === proj.yarnStashId
          ? { ...y, skeins: Math.max(0, Number((y.skeins - skeinsUsed).toFixed(2))) }
          : y
      )
    );
    setProjects((prev) =>
      prev.map((p) =>
        p.id === proj.id ? { ...p, usedSkeins: skeinsUsed, yarnDeducted: true } : p
      )
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Проекты вязания
          </h1>
          <p className="text-sm text-[#6E675F]">
            Встроенный счётчик рядов в каждом проекте, этапы и списание мотков со склада
          </p>
        </div>
        <button
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#4B6B58] text-white text-sm font-medium"
        >
          <Plus className="w-4 h-4" /> Новый проект
        </button>
      </div>

      {showNew && (
        <form
          onSubmit={handleAdd}
          className="bg-white border border-[#4B6B58]/30 rounded-2xl p-4 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Название (например: Свитер регланом)"
              className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm"
            />
            <select
              value={craft}
              onChange={(e) => setCraft(e.target.value as KnittingCraft)}
              className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm"
            >
              <option value="knitting">Спицы</option>
              <option value="crochet">Крючок</option>
            </select>
            <input
              type="number"
              step="0.25"
              value={needleMm}
              onChange={(e) => setNeedleMm(e.target.value)}
              placeholder="Спицы/крючок (мм)"
              className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Заметки: плотность, размер, номер цвета…"
            className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm"
          />
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#1F1D1B] text-white font-medium">
              Создать проект
            </button>
          </div>
        </form>
      )}

      {projects.length === 0 ? (
        <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
          Проектов вязания пока нет. Выберите схему в Каталоге или создайте свой проект выше.
        </div>
      ) : (
        <div className="space-y-4">
          {projects.map((p) => {
            const doneCount = p.steps.filter((s) => s.done).length;
            const linkedYarn = yarnStash.find((y) => y.id === p.yarnStashId);
            return (
              <div
                key={p.id}
                className="bg-white border border-[#EAE4DC] rounded-2xl p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#4B6B58]/15 text-[#2E4839]">
                        {p.craft === 'knitting' ? 'Спицы' : 'Крючок'} {p.needleMm} мм
                      </span>
                      <span className="text-xs text-[#7B746B]">{p.createdAt}</span>
                    </div>
                    <h3 className="font-bold text-base text-[#1F1D1B] mt-1">{p.title}</h3>
                    {p.sourceUrl && (
                      <a
                        href={p.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#4B6B58] hover:underline mt-0.5"
                      >
                        Открыть описание схемы <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {/* Inline quick row counter */}
                  <div className="flex items-center gap-2 bg-[#FAF8F5] border border-[#EAE4DC] rounded-xl p-1.5">
                    <button
                      onClick={() => bumpRow(p.id, -1)}
                      className="p-2 rounded-lg bg-white border border-[#DDD5C9]"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <div className="px-2 text-center min-w-[54px]">
                      <div className="text-[10px] text-[#7B746B]">Ряд</div>
                      <div className="font-black text-lg leading-none tabular-nums">{p.currentRow}</div>
                    </div>
                    <button
                      onClick={() => bumpRow(p.id, 1)}
                      className="p-2 rounded-lg bg-[#4B6B58] text-white"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setProjects((prev) => prev.filter((x) => x.id !== p.id))}
                      className="p-2 rounded-lg text-[#9A9288] hover:text-rose-600 ml-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {linkedYarn && (
                  <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      Пряжа: <strong>{linkedYarn.name}</strong> (остаток: {linkedYarn.skeins} мот.)
                    </span>
                    {!p.yarnDeducted ? (
                      <button
                        onClick={() => deductYarn(p, 1)}
                        className="px-2.5 py-1 rounded-lg bg-[#4B6B58] text-white font-medium"
                      >
                        Списать 1 моток
                      </button>
                    ) : (
                      <span className="text-[#4B6B58] font-semibold">Списано ✓</span>
                    )}
                  </div>
                )}

                {p.notes && <p className="text-xs text-[#554F48]">{p.notes}</p>}

                {/* Steps checklist */}
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-[#7B746B]">
                    Этапы ({doneCount}/{p.steps.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {p.steps.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => toggleStep(p.id, s.id)}
                        className={`flex items-center gap-2 text-left px-2.5 py-1.5 rounded-xl border text-xs transition ${
                          s.done
                            ? 'bg-[#4B6B58]/10 border-[#4B6B58]/30 text-[#2E4839] line-through'
                            : 'bg-[#FAF8F5] border-[#EAE4DC] text-[#3F3A35]'
                        }`}
                      >
                        {s.done ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#4B6B58]" />
                        ) : (
                          <Circle className="w-4 h-4 shrink-0 text-[#B8B0A5]" />
                        )}
                        <span>{s.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
