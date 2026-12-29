import { useState } from 'react';
import { Plus, Search, Trash2, Sparkles, Camera, X } from 'lucide-react';
import { suggestKnittingProjects, YARN_WEIGHT_SPECS } from '../data/knittingData';
import { deleteImageFromStore, saveImageToStore } from '../services/pdfStore';
import { StoredImage } from './StoredImage';
import type { YarnStashItem, YarnWeight } from '../types/knitting';

interface YarnStashViewProps {
  yarnStash: YarnStashItem[];
  setYarnStash: React.Dispatch<React.SetStateAction<YarnStashItem[]>>;
  onStartProjectFromYarn: (item: YarnStashItem) => void;
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 480;
        const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject('Canvas error');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function YarnStashView({
  yarnStash,
  setYarnStash,
  onStartProjectFromYarn,
}: YarnStashViewProps) {
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [composition, setComposition] = useState('100% меринос');
  const [weight, setWeight] = useState<YarnWeight>('dk');
  const [metersPer100g, setMetersPer100g] = useState('250');
  const [skeins, setSkeins] = useState('5');
  const [gramsPerSkein, setGramsPerSkein] = useState('50');
  const [color, setColor] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(undefined);

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImage(file);
      setPhotoPreview(dataUrl);
    } catch {
      // ignore
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    let photoStorageId: string | undefined;
    if (photoPreview) {
      const id = `yarn-img-${Date.now()}`;
      try {
        await saveImageToStore(id, photoPreview);
        photoStorageId = id;
      } catch {
        // ignore
      }
    }
    const item: YarnStashItem = {
      id: `yarn-${Date.now()}`,
      name: name.trim(),
      composition: composition.trim() || 'Шерсть',
      weight,
      metersPer100g: Math.max(30, parseInt(metersPer100g, 10) || 250),
      skeins: Math.max(0.1, parseFloat(skeins) || 1),
      gramsPerSkein: Math.max(10, parseInt(gramsPerSkein, 10) || 50),
      color: color.trim() || 'Без указания',
      lotNumber: lotNumber.trim() || undefined,
      notes: notes.trim(),
      photoStorageId,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setYarnStash((prev) => [item, ...prev]);
    setName('');
    setColor('');
    setLotNumber('');
    setNotes('');
    setPhotoPreview(undefined);
    setShowForm(false);
  };

  const deleteItem = (id: string) => {
    const target = yarnStash.find((x) => x.id === id);
    if (target?.photoStorageId) deleteImageFromStore(target.photoStorageId).catch(() => {});
    setYarnStash((prev) => prev.filter((x) => x.id !== id));
  };

  const filtered = yarnStash.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.composition.toLowerCase().includes(q) ||
      item.color.toLowerCase().includes(q)
    );
  });

  const totalGrams = yarnStash.reduce((s, i) => s + i.skeins * i.gramsPerSkein, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Склад пряжи
          </h1>
          <p className="text-sm text-[#6E675F]">
            В запасах: <strong className="text-[#1F1D1B]">{yarnStash.length} позиций</strong> ·{' '}
            <strong className="text-[#4B6B58]">{(totalGrams / 1000).toFixed(2)} кг</strong>
          </p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#4B6B58] text-white text-sm font-medium hover:bg-[#3C5848] transition"
        >
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showForm ? 'Закрыть форму' : 'Добавить пряжу'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleAdd}
          className="bg-white border border-[#4B6B58]/30 rounded-2xl p-4 sm:p-5 space-y-3.5"
        >
          <div className="text-sm font-bold text-[#1F1D1B]">Новая пряжа / бобина</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-[#6E675F] mb-1">Название *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например: Drops Daisy / Alize Lanagold"
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[#6E675F] mb-1">Состав</label>
              <input
                value={composition}
                onChange={(e) => setComposition(e.target.value)}
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[#6E675F] mb-1">Толщина</label>
              <select
                value={weight}
                onChange={(e) => setWeight(e.target.value as YarnWeight)}
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm"
              >
                {YARN_WEIGHT_SPECS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[#6E675F] mb-1">Мотков</label>
                <input
                  type="number"
                  step="0.5"
                  value={skeins}
                  onChange={(e) => setSkeins(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[#6E675F] mb-1">г/моток</label>
                <input
                  type="number"
                  value={gramsPerSkein}
                  onChange={(e) => setGramsPerSkein(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[#6E675F] mb-1">м/100г</label>
                <input
                  type="number"
                  value={metersPer100g}
                  onChange={(e) => setMetersPer100g(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[#6E675F] mb-1">Цвет</label>
                <input
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="Молочный, №14"
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[#6E675F] mb-1">Партия (Lot)</label>
                <input
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  placeholder="A204"
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2.5 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex items-end">
              <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-[#4B6B58]/50 bg-[#FAF8F5] text-xs font-medium text-[#4B6B58] cursor-pointer">
                <Camera className="w-4 h-4" />
                {photoPreview ? 'Фото загружено ✓' : 'Фото мотка'}
                <input type="file" accept="image/*" capture="environment" onChange={handlePhoto} className="hidden" />
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#1F1D1B] text-white text-sm font-medium"
            >
              Сохранить на склад
            </button>
          </div>
        </form>
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-[#8B8379] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по названию, составу, цвету…"
          className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#EAE4DC] text-sm"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
          Склад пряжи пока пуст. Добавьте свои мотки и бобины, чтобы знать точный метраж и партии.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const totalG = Math.round(item.skeins * item.gramsPerSkein);
            const totalM = Math.round((totalG / 100) * item.metersPer100g);
            const ideas = suggestKnittingProjects(totalM, item.weight);
            return (
              <div
                key={item.id}
                className="bg-white border border-[#EAE4DC] rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {item.photoStorageId ? (
                    <StoredImage
                      photoStorageId={item.photoStorageId}
                      alt={item.name}
                      className="w-full h-36 object-cover border-b border-[#F0EAE2]"
                    />
                  ) : (
                    <div className="w-full h-24 bg-gradient-to-br from-[#EAF0EC] to-[#DCE6DF] flex items-center justify-between px-4 border-b border-[#EAE4DC]">
                      <span className="text-xs font-semibold uppercase text-[#2E4839]">
                        {item.composition}
                      </span>
                      <span className="text-xl font-bold text-[#4B6B58]">{totalM} м</span>
                    </div>
                  )}

                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-base text-[#1F1D1B]">{item.name}</h3>
                        <p className="text-xs text-[#6E675F]">
                          {item.skeins} мот. × {item.gramsPerSkein} г ({totalG} г · {totalM} м)
                        </p>
                      </div>
                      <button
                        onClick={() => deleteItem(item.id)}
                        className="p-1.5 rounded-lg text-[#9A9288] hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#EAE4DC]">
                        {item.color}
                      </span>
                      {item.lotNumber && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900">
                          Партия: {item.lotNumber}
                        </span>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-2.5">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-[#4B6B58] mb-1">
                        <Sparkles className="w-3.5 h-3.5" /> На что хватит {totalM} м:
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {ideas.map((idea) => (
                          <span
                            key={idea}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-white border border-[#EAE4DC]"
                          >
                            {idea}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4">
                  <button
                    onClick={() => onStartProjectFromYarn(item)}
                    className="w-full py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
                  >
                    Начать проект из этой пряжи
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
