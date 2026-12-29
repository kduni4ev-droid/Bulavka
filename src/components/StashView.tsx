import { useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Sparkles,
  CheckCircle2,
  Camera,
  Scissors,
  X,
} from 'lucide-react';
import { FABRIC_CATALOG, suggestGarments } from '../data/fabrics';
import { deleteImageFromStore, saveImageToStore } from '../services/pdfStore';
import { StoredImage } from './StoredImage';
import type { StashItem } from '../types';

interface StashViewProps {
  stash: StashItem[];
  setStash: React.Dispatch<React.SetStateAction<StashItem[]>>;
  onStartProjectFromStash: (item: StashItem) => void;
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

export function StashView({ stash, setStash, onStartProjectFromStash }: StashViewProps) {
  const [search, setSearch] = useState('');
  const [filterFabric, setFilterFabric] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);

  // New item form state
  const [name, setName] = useState('');
  const [fabricId, setFabricId] = useState(FABRIC_CATALOG[0].id);
  const [meters, setMeters] = useState('1.5');
  const [widthCm, setWidthCm] = useState('150');
  const [color, setColor] = useState('');
  const [prewashed, setPrewashed] = useState(false);
  const [notes, setNotes] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      setPhotoDataUrl(compressed);
    } catch {
      // ignore image errors
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    let photoStorageId: string | undefined;
    if (photoDataUrl) {
      const imgId = `stash-img-${Date.now()}`;
      try {
        await saveImageToStore(imgId, photoDataUrl);
        photoStorageId = imgId;
      } catch {
        // fallback handled below if binary store fails
      }
    }
    const newItem: StashItem = {
      id: `stash-${Date.now()}`,
      name: name.trim(),
      fabricId,
      meters: Math.max(0.1, parseFloat(meters) || 1),
      widthCm: Math.max(50, parseInt(widthCm, 10) || 150),
      color: color.trim() || 'Без указания',
      status: 'in_stock',
      prewashed,
      notes: notes.trim(),
      photoStorageId,
      photoDataUrl: photoStorageId ? undefined : photoDataUrl,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setStash((prev) => [newItem, ...prev]);
    setName('');
    setMeters('1.5');
    setColor('');
    setPrewashed(false);
    setNotes('');
    setPhotoDataUrl(undefined);
    setShowForm(false);
  };

  const togglePrewashed = (id: string) => {
    setStash((prev) =>
      prev.map((item) => (item.id === id ? { ...item, prewashed: !item.prewashed } : item))
    );
  };

  const deleteItem = (id: string) => {
    const target = stash.find((i) => i.id === id);
    if (target?.photoStorageId) {
      deleteImageFromStore(target.photoStorageId).catch(() => {});
    }
    setStash((prev) => prev.filter((item) => item.id !== id));
  };

  const filtered = stash.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.color.toLowerCase().includes(search.toLowerCase()) ||
      item.notes.toLowerCase().includes(search.toLowerCase());
    const matchesType = filterFabric === 'all' || item.fabricId === filterFabric;
    return matchesSearch && matchesType;
  });

  const totalMeters = stash.reduce((sum, i) => sum + i.meters, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Склад тканей («Анти-хомяк»)
          </h1>
          <p className="text-sm text-[#6E675F]">
            Всего в запасах: <strong className="text-[#1F1D1B]">{stash.length} отрезов</strong> ·{' '}
            <strong className="text-[#C85A3F]">{totalMeters.toFixed(1)} м</strong>
          </p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] transition"
        >
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showForm ? 'Закрыть форму' : 'Добавить отрез'}
        </button>
      </div>

      {/* Add Fabric Form */}
      {showForm && (
        <form
          onSubmit={handleAdd}
          className="bg-white border border-[#C85A3F]/30 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
        >
          <div className="text-sm font-bold text-[#1F1D1B]">Новый отрез ткани</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#6E675F] mb-1">Название *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например: Футер графит"
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E675F] mb-1">Тип ткани</label>
              <select
                value={fabricId}
                onChange={(e) => setFabricId(e.target.value)}
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
              >
                {FABRIC_CATALOG.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#6E675F] mb-1">Метраж (м)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={meters}
                  onChange={(e) => setMeters(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6E675F] mb-1">Ширина (см)</label>
                <input
                  type="number"
                  step="5"
                  min="50"
                  value={widthCm}
                  onChange={(e) => setWidthCm(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E675F] mb-1">Цвет / Принт</label>
              <input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Пыльная роза, мелкий цветок…"
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E675F] mb-1">Заметка</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Где купила, состав, усадка…"
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
              />
            </div>

            <div className="flex items-end gap-3">
              <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-[#C85A3F]/50 bg-[#FAF8F5] text-xs font-medium text-[#C85A3F] cursor-pointer hover:bg-rose-50/50 transition">
                <Camera className="w-4 h-4" />
                {photoDataUrl ? 'Фото загружено ✓' : 'Фото отреза'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F0EAE2]">
            <label className="inline-flex items-center gap-2 text-sm text-[#3F3A35] cursor-pointer">
              <input
                type="checkbox"
                checked={prewashed}
                onChange={(e) => setPrewashed(e.target.checked)}
                className="accent-[#4B6B58] w-4 h-4"
              />
              Ткань уже декатирована (постирана)
            </label>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#1F1D1B] text-white text-sm font-medium hover:bg-[#36322F] transition"
            >
              Сохранить на склад
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8B8379] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по названию, цвету, заметке…"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#EAE4DC] text-sm focus:outline-none focus:border-[#C85A3F]"
          />
        </div>
        <select
          value={filterFabric}
          onChange={(e) => setFilterFabric(e.target.value)}
          className="rounded-xl bg-white border border-[#EAE4DC] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
        >
          <option value="all">Все типы тканей</option>
          {FABRIC_CATALOG.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </div>

      {/* Cards */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
          Отрезов по вашему запросу не найдено.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const fabricSpec = FABRIC_CATALOG.find((f) => f.id === item.fabricId);
            const ideas = suggestGarments(item.fabricId, item.meters);
            return (
              <div
                key={item.id}
                className="bg-white border border-[#EAE4DC] rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xs"
              >
                <div>
                  {item.photoStorageId || item.photoDataUrl ? (
                    <StoredImage
                      photoStorageId={item.photoStorageId}
                      fallbackDataUrl={item.photoDataUrl}
                      alt={item.name}
                      className="w-full h-36 object-cover border-b border-[#F0EAE2]"
                    />
                  ) : (
                    <div className="w-full h-24 bg-gradient-to-br from-[#F3ECE3] to-[#E7DDD0] flex items-center justify-between px-4 border-b border-[#EAE4DC]">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#7A6F63]">
                        {fabricSpec?.groupLabel || 'Ткань'}
                      </span>
                      <span className="text-2xl font-bold text-[#C85A3F]">{item.meters} м</span>
                    </div>
                  )}

                  <div className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-base text-[#1F1D1B] leading-snug">
                          {item.name}
                        </h3>
                        <p className="text-xs text-[#6E675F]">
                          {fabricSpec?.name} · {item.meters} м × {item.widthCm} см
                        </p>
                      </div>
                      <button
                        onClick={() => deleteItem(item.id)}
                        className="p-1.5 rounded-lg text-[#9A9288] hover:text-rose-600 hover:bg-rose-50 transition"
                        title="Удалить"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A453F]">
                        {item.color}
                      </span>
                      {item.isScrap && (
                        <span className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-800 font-semibold">
                          Лоскут
                        </span>
                      )}
                      <button
                        onClick={() => togglePrewashed(item.id)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border transition ${
                          item.prewashed
                            ? 'bg-[#4B6B58]/10 border-[#4B6B58]/30 text-[#2E4839]'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {item.prewashed ? 'Декатирована' : 'Не стирана'}
                      </button>
                    </div>

                    {item.notes && (
                      <p className="text-xs text-[#6E675F] italic">«{item.notes}»</p>
                    )}

                    {/* Offline smart garment ideas */}
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-2.5">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-[#4B6B58] mb-1">
                        <Sparkles className="w-3.5 h-3.5" /> На что хватит {item.meters} м:
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {ideas.map((idea) => (
                          <span
                            key={idea}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-white border border-[#EAE4DC] text-[#3F3A35]"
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
                    onClick={() => onStartProjectFromStash(item)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    Начать проект из этой ткани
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
