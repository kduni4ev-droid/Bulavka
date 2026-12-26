import { useState } from 'react';
import {
  Plus,
  Trash2,
  BookOpen,
  CheckCircle2,
  Circle,
  X,
  Scissors,
  FileText,
  Projector,
  Printer,
  Upload,
} from 'lucide-react';
import { GLOSSARY_TERMS, PROJECT_TEMPLATES } from '../data/glossary';
import { loadPdfFromStore, savePdfToStore } from '../services/pdfStore';
import { getFitRiskAssessment } from '../utils/fitRisk';
import type { SewingProject, StashItem, UserMachine } from '../types';

interface ProjectsViewProps {
  projects: SewingProject[];
  setProjects: React.Dispatch<React.SetStateAction<SewingProject[]>>;
  stash: StashItem[];
  setStash: React.Dispatch<React.SetStateAction<StashItem[]>>;
  garage: UserMachine[];
  onLogNeedleHours: (hours: number) => void;
  onOpenPdfInProjector: (
    name: string,
    bytes: Uint8Array,
    openPrint?: boolean,
    fitScaleX?: number,
    fitScaleY?: number
  ) => void;
}

export function ProjectsView({
  projects,
  setProjects,
  stash,
  setStash,
  garage,
  onLogNeedleHours,
  onOpenPdfInProjector,
}: ProjectsViewProps) {
  const [showNew, setShowNew] = useState(false);
  const [showGlossary, setShowGlossary] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(projects[0]?.id || null);

  // New project form
  const [title, setTitle] = useState('');
  const [templateKey, setTemplateKey] = useState<string>('sweatshirt');
  const [sizeLabel, setSizeLabel] = useState('44 / рост 168');
  const [stashItemId, setStashItemId] = useState<string>('');
  const [newStepText, setNewStepText] = useState('');
  const [needlePromptProjectId, setNeedlePromptProjectId] = useState<string | null>(null);
  const [scrapNotice, setScrapNotice] = useState<string>('');

  const activeProject = projects.find((p) => p.id === selectedId) || projects[0] || null;

  const createProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const tpl = PROJECT_TEMPLATES[templateKey] || PROJECT_TEMPLATES.sweatshirt;
    const proj: SewingProject = {
      id: `proj-${Date.now()}`,
      title: title.trim(),
      template: tpl.label,
      stashItemId: stashItemId || undefined,
      sizeLabel: sizeLabel.trim() || 'Свои мерки',
      status: 'in_progress',
      adjustments: '',
      steps: tpl.steps.map((s, i) => ({ ...s, id: `st-${Date.now()}-${i}` })),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setProjects((prev) => [proj, ...prev]);
    setSelectedId(proj.id);
    setTitle('');
    setShowNew(false);
  };

  const toggleStep = (projectId: string, stepId: string) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const steps = p.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s));
        const allDone = steps.length > 0 && steps.every((s) => s.done);
        if (allDone && p.status !== 'done' && garage.length > 0) {
          setNeedlePromptProjectId(projectId);
        }
        return { ...p, steps, status: allDone ? 'done' : 'in_progress' };
      })
    );
  };

  const updateProjectField = <K extends keyof SewingProject>(
    projectId: string,
    field: K,
    value: SewingProject[K]
  ) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, [field]: value } : p))
    );
  };

  const handleDeductFromStash = (project: SewingProject) => {
    if (!project.stashItemId) return;
    const used = Math.max(0.1, project.usedMeters || 1);
    const target = stash.find((s) => s.id === project.stashItemId);
    if (!target) return;
    const remaining = Math.max(0, Number((target.meters - used).toFixed(2)));
    const becomesScrap = remaining > 0 && remaining <= 0.5;

    setStash((prev) =>
      prev.map((s) =>
        s.id === target.id
          ? {
              ...s,
              meters: remaining,
              isScrap: becomesScrap ? true : s.isScrap,
              status: remaining === 0 ? 'used' : s.status,
            }
          : s
      )
    );
    updateProjectField(project.id, 'fabricDeducted', true);
    if (becomesScrap) {
      setScrapNotice(
        `Списано ${used} м. Остаток ${remaining} м (≤ 0.5 м) автоматически переведён в категорию «Лоскут»!`
      );
    } else {
      setScrapNotice(`Списано ${used} м со склада. Остаток: ${remaining} м.`);
    }
    setTimeout(() => setScrapNotice(''), 5000);
  };

  const addCustomStep = (projectId: string) => {
    if (!newStepText.trim()) return;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              steps: [
                ...p.steps,
                { id: `st-${Date.now()}`, title: newStepText.trim(), done: false },
              ],
            }
          : p
      )
    );
    setNewStepText('');
  };

  const updateAdjustments = (projectId: string, adjustments: string) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, adjustments } : p))
    );
  };

  const deleteProject = (projectId: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (selectedId === projectId) setSelectedId(null);
  };

  const handleOpenSavedPdf = async (project: SewingProject, openPrint: boolean) => {
    if (!project.pdfStorageId) return;
    const saved = await loadPdfFromStore(project.pdfStorageId);
    if (saved) {
      onOpenPdfInProjector(
        saved.name,
        saved.bytes,
        openPrint,
        project.fitScaleX || 100,
        project.fitScaleY || 100
      );
    }
  };

  const updateProjectFitScale = (projectId: string, axis: 'fitScaleX' | 'fitScaleY', val: number) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, [axis]: val } : p))
    );
  };

  const handleAttachPdfToProject = async (
    projectId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    const storageId = `pdf-${Date.now()}`;
    await savePdfToStore(storageId, file.name, buf);
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId ? { ...p, pdfStorageId: storageId, pdfFileName: file.name } : p
      )
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Навигатор пошива
          </h1>
          <p className="text-sm text-[#6E675F]">
            Пошаговый трекер проектов и корректировок, чтобы «недошивы» доходили до финала
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowGlossary((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition ${
              showGlossary
                ? 'bg-[#4B6B58] text-white border-[#4B6B58]'
                : 'bg-white text-[#4A453F] border-[#EAE4DC] hover:border-[#4B6B58]'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Словарь
          </button>
          <button
            onClick={() => setShowNew((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] transition"
          >
            {showNew ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            Новый проект
          </button>
        </div>
      </div>

      {/* Glossary drawer */}
      {showGlossary && (
        <div className="bg-white border border-[#4B6B58]/30 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#2E4839]">Швейный словарь терминов</h2>
            <button onClick={() => setShowGlossary(false)} className="text-[#6E675F] hover:text-[#1F1D1B]">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {GLOSSARY_TERMS.map((g) => (
              <div key={g.term} className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3">
                <div className="font-bold text-sm text-[#1F1D1B]">{g.term}</div>
                <div className="text-xs font-medium text-[#C85A3F] mb-1">{g.short}</div>
                <p className="text-xs text-[#554F48]">{g.details}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New project form */}
      {showNew && (
        <form
          onSubmit={createProject}
          className="bg-white border border-[#C85A3F]/30 rounded-2xl p-4 space-y-3"
        >
          <div className="text-sm font-bold text-[#1F1D1B]">Создать проект пошива</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Название (например: Худи оверсайз)"
              className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
            />
            <select
              value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value)}
              className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
            >
              {Object.entries(PROJECT_TEMPLATES).map(([key, tpl]) => (
                <option key={key} value={key}>
                  Шаблон: {tpl.label}
                </option>
              ))}
            </select>
            <input
              value={sizeLabel}
              onChange={(e) => setSizeLabel(e.target.value)}
              placeholder="Размер / рост"
              className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
            />
            <select
              value={stashItemId}
              onChange={(e) => setStashItemId(e.target.value)}
              className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
            >
              <option value="">Без привязки к складу</option>
              {stash.map((s) => (
                <option key={s.id} value={s.id}>
                  Ткань: {s.name} ({s.meters} м)
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#1F1D1B] text-white text-sm font-medium hover:bg-[#36322F] transition"
            >
              Создать с пошаговым планом
            </button>
          </div>
        </form>
      )}

      {/* Main layout */}
      {projects.length === 0 ? (
        <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
          Проектов пока нет. Нажмите «Новый проект» или выберите ткань на складе.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Project List */}
          <div className="lg:col-span-4 space-y-2.5">
            {projects.map((p) => {
              const doneCount = p.steps.filter((s) => s.done).length;
              const pct = p.steps.length ? Math.round((doneCount / p.steps.length) * 100) : 0;
              const isSelected = activeProject?.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={`w-full text-left p-4 rounded-2xl border transition ${
                    isSelected
                      ? 'bg-white border-[#C85A3F] shadow-xs'
                      : 'bg-white/70 border-[#EAE4DC] hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-sm text-[#1F1D1B]">{p.title}</div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        pct === 100
                          ? 'bg-[#4B6B58]/15 text-[#2E4839]'
                          : 'bg-[#FAF8F5] text-[#6E675F]'
                      }`}
                    >
                      {pct}%
                    </span>
                  </div>
                  <div className="text-xs text-[#6E675F] mt-1">
                    {p.sizeLabel} · {doneCount}/{p.steps.length} шагов
                  </div>
                  <div className="h-1.5 bg-[#EFEAE2] rounded-full overflow-hidden mt-2.5">
                    <div
                      className="h-full bg-[#4B6B58] rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Project Steps */}
          {activeProject && (
            <div className="lg:col-span-8 bg-white border border-[#EAE4DC] rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#F0EAE2] pb-3">
                <div>
                  <div className="text-xs text-[#6E675F] flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5 text-[#C85A3F]" />
                    {activeProject.template} · {activeProject.sizeLabel}
                  </div>
                  <h2 className="text-xl font-bold text-[#1F1D1B] mt-0.5">
                    {activeProject.title}
                  </h2>
                  {activeProject.stashItemId && (
                    <div className="text-xs text-[#4B6B58] mt-1">
                      Ткань со склада:{' '}
                      {stash.find((s) => s.id === activeProject.stashItemId)?.name || 'Отрез'}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => deleteProject(activeProject.id)}
                  className="p-2 rounded-lg text-[#9A9288] hover:text-rose-600 hover:bg-rose-50 transition"
                  title="Удалить проект"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Saved PDF pattern & real X/Y fit sliders inside Project */}
              {activeProject.pdfStorageId ? (
                <div className="rounded-xl bg-[#4B6B58]/10 border border-[#4B6B58]/30 p-3.5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#2E4839]">
                    <FileText className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      Выкройка сохранена: {activeProject.pdfFileName || 'pattern.pdf'}
                    </span>
                  </div>

                  {/* Real X / Y pattern fit adjustment right inside the Project */}
                  <div className="bg-white/80 rounded-xl p-3 space-y-2 border border-[#4B6B58]/20">
                    <div className="text-[11px] font-bold text-[#1F1D1B]">
                      Подгонка выкройки PDF (применяется к Проектору и печати A4)
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#4A453F]">Ширина (X — размер/обхваты)</span>
                        <span className="font-mono font-bold text-[#C85A3F]">
                          {activeProject.fitScaleX || 100}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="80"
                        max="120"
                        step="0.5"
                        value={activeProject.fitScaleX || 100}
                        onChange={(e) =>
                          updateProjectFitScale(activeProject.id, 'fitScaleX', Number(e.target.value))
                        }
                        className="w-full accent-[#C85A3F]"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#4A453F]">Длина (Y — рост)</span>
                        <span className="font-mono font-bold text-[#4B6B58]">
                          {activeProject.fitScaleY || 100}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="80"
                        max="120"
                        step="0.5"
                        value={activeProject.fitScaleY || 100}
                        onChange={(e) =>
                          updateProjectFitScale(activeProject.id, 'fitScaleY', Number(e.target.value))
                        }
                        className="w-full accent-[#4B6B58]"
                      />
                    </div>
                    <div
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                        getFitRiskAssessment(
                          activeProject.fitScaleX || 100,
                          activeProject.fitScaleY || 100
                        ).classes
                      }`}
                    >
                      {
                        getFitRiskAssessment(
                          activeProject.fitScaleX || 100,
                          activeProject.fitScaleY || 100
                        ).label
                      }
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenSavedPdf(activeProject, false)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
                    >
                      <Projector className="w-3.5 h-3.5" />
                      Открыть в Проекторе
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenSavedPdf(activeProject, true)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#4B6B58] text-white text-xs font-medium hover:bg-[#3C5848] transition"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Нарезать на A4 (1:1)
                    </button>
                  </div>
                </div>
              ) : (
                <label className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-dashed border-[#C85A3F]/50 bg-[#FAF8F5] text-xs font-medium text-[#C85A3F] cursor-pointer hover:bg-rose-50/40 transition">
                  <Upload className="w-4 h-4" />
                  Прикрепить PDF-выкройку к проекту
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => handleAttachPdfToProject(activeProject.id, e)}
                    className="hidden"
                  />
                </label>
              )}

              {/* Checklist */}
              <div className="space-y-2">
                {activeProject.steps.map((step, index) => (
                  <button
                    key={step.id}
                    onClick={() => toggleStep(activeProject.id, step.id)}
                    className={`w-full text-left flex items-start gap-3 p-3 rounded-xl border transition ${
                      step.done
                        ? 'bg-[#4B6B58]/8 border-[#4B6B58]/25 text-[#647369]'
                        : 'bg-[#FAF8F5] border-[#EAE4DC] hover:border-[#C85A3F]/50 text-[#1F1D1B]'
                    }`}
                  >
                    {step.done ? (
                      <CheckCircle2 className="w-5 h-5 text-[#4B6B58] shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-5 h-5 text-[#B5ACA0] shrink-0 mt-0.5" />
                    )}
                    <span className={`text-sm ${step.done ? 'line-through' : 'font-medium'}`}>
                      {index + 1}. {step.title}
                    </span>
                  </button>
                ))}
              </div>

              {/* Add custom step */}
              <div className="flex gap-2">
                <input
                  value={newStepText}
                  onChange={(e) => setNewStepText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomStep(activeProject.id);
                    }
                  }}
                  placeholder="Добавить свой шаг (например: пришить бирку)…"
                  className="flex-1 rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                />
                <button
                  onClick={() => addCustomStep(activeProject.id)}
                  className="px-4 py-2 rounded-xl bg-[#EFEAE2] text-[#1F1D1B] text-sm font-medium hover:bg-[#E4DDD2] transition"
                >
                  Добавить
                </button>
              </div>

              {/* Auto needle-hours prompt when project completed */}
              {needlePromptProjectId === activeProject.id && garage.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 space-y-2">
                  <div className="font-bold">
                    Проект готов! Списать часы ресурса иглы с вашей машинки?
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['Футболка +1.5ч', 1.5],
                        ['Худи +2.5ч', 2.5],
                        ['Брюки +3ч', 3],
                        ['Пальто +6ч', 6],
                      ] as [string, number][]
                    ).map(([lbl, hrs]) => (
                      <button
                        key={lbl}
                        onClick={() => {
                          onLogNeedleHours(hrs);
                          setNeedlePromptProjectId(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 font-semibold hover:bg-amber-100"
                      >
                        {lbl}
                      </button>
                    ))}
                    <button
                      onClick={() => setNeedlePromptProjectId(null)}
                      className="px-2.5 py-1 rounded-lg text-amber-800 hover:underline"
                    >
                      Пропустить
                    </button>
                  </div>
                </div>
              )}

              {/* Stash deduction + Project Cost Calculator */}
              <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5 space-y-3">
                <div className="text-xs font-bold text-[#1F1D1B]">
                  Расход ткани и себестоимость проекта
                </div>

                {activeProject.stashItemId && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[#6E675F]">Потрачено (м):</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={activeProject.usedMeters ?? 1.5}
                      onChange={(e) =>
                        updateProjectField(
                          activeProject.id,
                          'usedMeters',
                          parseFloat(e.target.value) || 0
                        )
                      }
                      className="w-20 rounded-lg border border-[#DDD5C9] bg-white px-2 py-1 font-semibold"
                    />
                    <button
                      type="button"
                      disabled={activeProject.fabricDeducted}
                      onClick={() => handleDeductFromStash(activeProject)}
                      className="px-3 py-1.5 rounded-lg bg-[#4B6B58] text-white font-medium disabled:opacity-50 hover:bg-[#3C5848] transition"
                    >
                      {activeProject.fabricDeducted ? 'Списано со склада ✓' : 'Списать со склада'}
                    </button>
                  </div>
                )}

                {scrapNotice && (
                  <div className="text-xs text-[#2E4839] font-medium bg-[#4B6B58]/10 rounded-lg px-2.5 py-1.5">
                    {scrapNotice}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="block text-[11px] text-[#6E675F] mb-0.5">Ткань (₽)</label>
                    <input
                      type="number"
                      min="0"
                      value={activeProject.fabricCost ?? ''}
                      onChange={(e) =>
                        updateProjectField(
                          activeProject.id,
                          'fabricCost',
                          parseFloat(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full rounded-lg border border-[#DDD5C9] bg-white px-2 py-1.5 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#6E675F] mb-0.5">Фурнитура (₽)</label>
                    <input
                      type="number"
                      min="0"
                      value={activeProject.notionsCost ?? ''}
                      onChange={(e) =>
                        updateProjectField(
                          activeProject.id,
                          'notionsCost',
                          parseFloat(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="w-full rounded-lg border border-[#DDD5C9] bg-white px-2 py-1.5 font-semibold"
                    />
                  </div>
                  <div className="rounded-lg bg-white border border-[#EAE4DC] p-1.5 flex flex-col justify-center items-center">
                    <span className="text-[10px] text-[#7B746B]">Итого</span>
                    <span className="text-sm font-bold text-[#C85A3F]">
                      {((activeProject.fabricCost || 0) + (activeProject.notionsCost || 0)).toLocaleString('ru-RU')} ₽
                    </span>
                  </div>
                </div>
              </div>

              {/* Adjustments memo */}
              <div className="pt-2 border-t border-[#F0EAE2]">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E675F] mb-1.5">
                  Заметки и корректировки посадки (на будущее)
                </label>
                <textarea
                  rows={2}
                  value={activeProject.adjustments}
                  onChange={(e) => updateAdjustments(activeProject.id, e.target.value)}
                  placeholder="Например: укоротила спинку на 1.5 см, добавила +2 см к длине рукава…"
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
