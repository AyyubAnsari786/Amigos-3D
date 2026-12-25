import { useState, useRef } from 'react';
import { Upload, CheckCircle2, Loader2, Box } from 'lucide-react';
import { ModelViewer3D } from '../three/ModelViewer3D';
import { uploadCustomerReference } from '../lib/storeService';
import type { ModelFormat, ProceduralSculptureType } from '../types';

interface CustomizePageProps {
  currencySymbol: string;
  onAddCustomToCart: (item: {
    productId: string;
    productName: string;
    imageUrl: string;
    unitPrice: number;
    quantity: number;
    selectedSize: string;
    selectedColor: string;
    selectedMaterial: string;
    customizationNotes: string;
    referenceFileUrl?: string;
  }) => void;
}

const CUSTOM_SIZES = [
  { label: 'Compact (10 cm)' },
  { label: 'Standard (15 cm)' },
  { label: 'Gallery (22 cm)' },
  { label: 'Statement (30 cm)' },
];

const CUSTOM_MATERIALS = [
  'High-Detail SLA Resin',
  'Silk Metallic PLA+',
  'Matte Tough Resin',
  'Carbon-Fiber Reinforced PLA',
  'Optical Lithophane Translucent',
];

const CUSTOM_FINISHES = ['Antique Gold', 'Obsidian Matte', 'Royal Purple Silk', 'Sapphire Resin', 'Ivory Marble', 'Brushed Bronze'];

export function CustomizePage({ onAddCustomToCart }: CustomizePageProps) {
  const [title, setTitle] = useState('');
  const [sizeIdx, setSizeIdx] = useState(1);
  const [material, setMaterial] = useState(CUSTOM_MATERIALS[0]);
  const [finish, setFinish] = useState(CUSTOM_FINISHES[0]);
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedFormat, setUploadedFormat] = useState<ModelFormat>('procedural');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [previewShape, setPreviewShape] = useState<ProceduralSculptureType>('ganesha');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedSize = CUSTOM_SIZES[sizeIdx];

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const result = await uploadCustomerReference(file);
      setUploadedUrl(result.url);
      setUploadedFileName(file.name);
      if (result.format === 'glb' || result.format === 'gltf' || result.format === 'stl') {
        setUploadedFormat(result.format);
      } else {
        setUploadedFormat('procedural');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload file.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const label = title.trim() || 'Custom 3D Printed Commission';
    const noteParts = [
      uploadedFileName ? `Uploaded file: ${uploadedFileName}` : '',
      notes.trim(),
    ].filter(Boolean);

    onAddCustomToCart({
      productId: `custom-${Date.now()}`,
      productName: label,
      imageUrl: uploadedFormat === 'procedural' && uploadedUrl ? uploadedUrl : '',
      unitPrice: 1,
      quantity: 1,
      selectedSize: selectedSize.label,
      selectedColor: finish,
      selectedMaterial: material,
      customizationNotes: noteParts.join(' — ') || 'Custom 3D studio request',
      referenceFileUrl: uploadedUrl || undefined,
    });
  };

  return (
    <section className="mx-auto max-w-[1280px] px-6 py-12 md:px-10 md:py-16">
      <div className="max-w-2xl border-b border-white/10 pb-8">
        <p className="text-xs font-medium tracking-[0.18em] text-[#a78bfa]">Bespoke Studio</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-white md:text-4xl">
          Customize Your Design
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-300">
          Upload an STL, GLB, or GLTF 3D file to inspect it directly in our viewport, or upload a
          reference photo for a custom sculpture or lithophane.
        </p>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-12">
        {/* Live 3D Inspector */}
        <div className="lg:col-span-7">
          <ModelViewer3D
            modelUrl={uploadedFormat !== 'procedural' ? uploadedUrl || undefined : undefined}
            modelFormat={uploadedFormat}
            proceduralType={previewShape}
            heightClass="h-[420px] md:h-[520px]"
            label="Custom 3D design preview"
          />

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <Box className="h-3.5 w-3.5 text-[#d4af37]" />
            <span>Preview sample geometry:</span>
            {(['ganesha', 'buddha', 'wolf', 'lithophane', 'villa', 'car', 'planter', 'lotus'] as ProceduralSculptureType[]).map(
              (shape) => (
                <button
                  key={shape}
                  type="button"
                  onClick={() => {
                    setUploadedFormat('procedural');
                    setPreviewShape(shape);
                  }}
                  className={`rounded-md px-2.5 py-1 capitalize transition-colors ${
                    uploadedFormat === 'procedural' && previewShape === shape
                      ? 'bg-[#d4af37]/20 text-[#f0d27a]'
                      : 'bg-white/5 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {shape}
                </button>
              ),
            )}
          </div>
        </div>

        {/* Customizer Form */}
        <form onSubmit={handleSubmit} className="rounded-xl border border-white/10 bg-[#101017] p-6 md:p-7 lg:col-span-5">
          <h2 className="font-display text-xl font-semibold text-white">Commission Details</h2>

          <div className="mt-5 space-y-5">
            <div>
              <label htmlFor="custom-title" className="block text-xs font-medium text-zinc-400">
                Project Name
              </label>
              <input
                id="custom-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Custom Family Lithophane or Logo Bust"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            {/* File upload */}
            <div>
              <label className="block text-xs font-medium text-zinc-400">
                Upload 3D File or Reference Image (.STL, .GLB, .GLTF, .JPG, .PNG)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".stl,.glb,.gltf,.jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleFileChange(file);
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="mt-1.5 flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-white/20 bg-[#0c0c13] px-4 py-6 text-center transition-colors hover:border-[#d4af37]/60"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin text-[#d4af37]" />
                    <span className="mt-2 text-xs text-zinc-300">Uploading and validating file…</span>
                  </>
                ) : uploadedFileName ? (
                  <>
                    <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                    <span className="mt-2 max-w-full truncate text-xs font-medium text-zinc-100">
                      {uploadedFileName}
                    </span>
                    <span className="mt-0.5 text-[11px] text-zinc-500">Click to replace file</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-6 w-6 text-[#d4af37]/80" />
                    <span className="mt-2 text-xs text-zinc-200">Click to attach STL, GLB, GLTF, or Photo</span>
                    <span className="mt-0.5 text-[11px] text-zinc-500">Images up to 5 MB · 3D models up to 25 MB</span>
                  </>
                )}
              </button>
              {uploadError && <p className="mt-2 text-xs text-rose-400">{uploadError}</p>}
            </div>

            {/* Scale */}
            <div>
              <label className="block text-xs font-medium text-zinc-400">Target Print Scale</label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {CUSTOM_SIZES.map((sz, i) => (
                  <button
                    key={sz.label}
                    type="button"
                    onClick={() => setSizeIdx(i)}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      sizeIdx === i
                        ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f0d27a]'
                        : 'border-white/12 bg-[#0c0c13] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Material & Finish */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cust-mat" className="block text-xs font-medium text-zinc-400">
                  Material
                </label>
                <select
                  id="cust-mat"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                >
                  {CUSTOM_MATERIALS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cust-finish" className="block text-xs font-medium text-zinc-400">
                  Color / Finish
                </label>
                <select
                  id="cust-finish"
                  value={finish}
                  onChange={(e) => setFinish(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3 py-2.5 text-sm text-zinc-100 focus:border-[#d4af37]/60 focus:outline-none"
                >
                  {CUSTOM_FINISHES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cust-notes" className="block text-xs font-medium text-zinc-400">
                Design Instructions
              </label>
              <textarea
                id="cust-notes"
                rows={3}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Dimensions, base text engraving, mounting holes, deadline, or finishing requests…"
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0c0c13] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d4af37]/60 focus:outline-none"
              />
            </div>

            <div className="border-t border-white/10 pt-4">
              <p className="text-[11px] text-zinc-500">
                Our studio confirms project timeline and custom finishing directly on WhatsApp or call.
              </p>
              <button
                type="submit"
                className="mt-4 w-full rounded-lg bg-[#d4af37] px-5 py-3 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a]"
              >
                Add Custom Print to Cart
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
