import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Check, ChevronRight, ChevronLeft, Server,
  Zap, AlertCircle, KeyRound, RefreshCw, Download, Copy
} from 'lucide-react';
import { apiFetch } from '../config/api';

interface CreateComputeWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (config: ComputeConfig) => Promise<void>;
  loading?: boolean;
  token?: string | null;
}

export interface ComputeConfig {
  name: string;
  environment: 'development' | 'staging' | 'production';
  instanceType: string;
  osImage: string;
  region: string;
  diskGb: number;
  assignPublicIp: boolean;
  /** Aravanta key pair name; registered with the provider as the EC2 KeyName. */
  keyName: string;
  /** Optional existing provider subnet id (used by the AWS driver). */
  subnetId: string;
  provider?: 'sandbox' | 'docker' | 'aws';
}

const STEPS = [
  { id: 1, name: 'Basic Config' },
  { id: 2, name: 'Compute & Disk' },
  { id: 3, name: 'Networking' },
  { id: 4, name: 'Access' },
  { id: 5, name: 'Review & Launch' },
];

const PROVIDER_INFO: Record<'sandbox' | 'docker' | 'aws', { label: string; tag: string; blurb: string }> = {
  sandbox: {
    label: 'Sovereign Sandbox',
    tag: 'Host',
    blurb: 'Isolated directory + real shell on the backend host. No Docker or cloud account needed.',
  },
  docker: {
    label: 'Local Docker',
    tag: 'Daemon',
    blurb: 'Runs a real container on the local Docker engine. Requires a reachable daemon.',
  },
  aws: {
    label: 'AWS Cloud EC2',
    tag: 'Cloud',
    blurb: 'Real EC2 instance via the AWS API. Requires configured AWS credentials.',
  },
};

interface InstanceType {
  id: string;
  vcpus: number;
  ram_gb: number;
  price_hr: number;
}

interface OsImage {
  id: string;
  name: string;
  aws_ami: boolean;
}

interface KeyPair {
  id: string;
  name: string;
  fingerprint: string;
  created_at?: string;
}

interface CreatedKeyPair extends KeyPair {
  private_key: string;
  provider_status: string;
  provider_detail?: any;
}

export const CreateComputeWizardModal: React.FC<CreateComputeWizardModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  loading = false,
  token = null,
}) => {
  const [currentStep, setCurrentStep] = useState(1);
  const [errorMsg, setErrorMsg] = useState('');

  // Form State
  const [name, setName] = useState('');
  const [environment, setEnvironment] = useState<'development' | 'staging' | 'production'>('development');
  const [provider, setProvider] = useState<'sandbox' | 'docker' | 'aws'>('sandbox');
  const [instanceType, setInstanceType] = useState('');
  const [osImage, setOsImage] = useState('');
  const [region, setRegion] = useState('');
  const [diskGb, setDiskGb] = useState(50);
  const [assignPublicIp, setAssignPublicIp] = useState(true);
  const [keyName, setKeyName] = useState('');
  const [subnetId, setSubnetId] = useState('');

  // Catalogs loaded from the backend (no hardcoded specs, prices, regions or key names)
  const [instanceTypes, setInstanceTypes] = useState<InstanceType[]>([]);
  const [osImages, setOsImages] = useState<OsImage[]>([]);
  const [regions, setRegions] = useState<{ id: string; name: string }[]>([]);
  const [keypairs, setKeypairs] = useState<KeyPair[]>([]);
  const [catalogError, setCatalogError] = useState('');

  // Key pair creation
  const [newKeyName, setNewKeyName] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState('');
  const [createdKey, setCreatedKey] = useState<CreatedKeyPair | null>(null);

  const loadCatalogs = useCallback(async () => {
    setCatalogError('');
    try {
      const [types, images, regs, keys] = await Promise.all([
        apiFetch<InstanceType[]>('/v1/compute/instance-types', { token }),
        apiFetch<OsImage[]>('/v1/compute/os-images', { token }),
        apiFetch<{ id: string; name: string }[]>('/v1/compute/regions', { token }),
        apiFetch<KeyPair[]>('/v1/compute/keypairs', { token }).catch(() => [] as KeyPair[]),
      ]);
      setInstanceTypes(types || []);
      setOsImages(images || []);
      setRegions(regs || []);
      setKeypairs(keys || []);
      setInstanceType((prev) => prev || types?.[0]?.id || '');
      setOsImage((prev) => prev || images?.[0]?.id || '');
      setRegion((prev) => prev || regs?.[0]?.id || '');
    } catch (err: any) {
      setCatalogError(err?.message || 'Could not load compute catalogs from the backend.');
    }
  }, [token]);

  useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setErrorMsg('');
      setName('');
      setCreatedKey(null);
      setNewKeyName('');
      setKeyError('');
      loadCatalogs();
    }
  }, [isOpen, loadCatalogs]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const selectedType = instanceTypes.find((t) => t.id === instanceType) || null;
  const selectedImage = osImages.find((i) => i.id === osImage) || null;

  const monthlyFromRate = (priceHr: number) => Math.round(priceHr * 730 * 100) / 100;

  const createKeyPair = async () => {
    const trimmed = newKeyName.trim();
    if (!trimmed) {
      setKeyError('Key pair name is required.');
      return;
    }
    if (!/^[a-zA-Z0-9-_]+$/.test(trimmed)) {
      setKeyError('Use only letters, digits, hyphens and underscores.');
      return;
    }
    setKeyBusy(true);
    setKeyError('');
    try {
      const res = await apiFetch<CreatedKeyPair>('/v1/compute/keypairs', {
        token,
        method: 'POST',
        skipRetry: true,
        body: JSON.stringify({
          name: trimmed,
          provider,
          region: provider === 'aws' ? region : undefined,
        }),
      });
      setCreatedKey(res);
      setKeyName(res.name);
      setNewKeyName('');
      const keys = await apiFetch<KeyPair[]>('/v1/compute/keypairs', { token }).catch(() => [] as KeyPair[]);
      setKeypairs(keys || []);
    } catch (err: any) {
      setKeyError(err?.message || 'Could not create the key pair.');
    } finally {
      setKeyBusy(false);
    }
  };

  const downloadPrivateKey = (key: CreatedKeyPair) => {
    const blob = new Blob([key.private_key], { type: 'application/x-pem-file' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${key.name}.pem`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const validateStep = (step: number): boolean => {
    setErrorMsg('');
    if (step === 1) {
      if (!name.trim()) {
        setErrorMsg('Instance name is required.');
        return false;
      }
      if (!/^[a-zA-Z0-9-]+$/.test(name.trim())) {
        setErrorMsg('Name must contain only alphanumeric characters and hyphens.');
        return false;
      }
      if (!region) {
        setErrorMsg('Select a region.');
        return false;
      }
    }
    if (step === 2) {
      if (!instanceType) {
        setErrorMsg('Select an instance size.');
        return false;
      }
      if (!osImage) {
        setErrorMsg('Select an operating system image.');
        return false;
      }
      if (provider === 'aws' && selectedImage && !selectedImage.aws_ami) {
        setErrorMsg(
          `'${selectedImage.name}' has no AMI mapping in the AWS driver, so it cannot be launched on AWS. ` +
          'Pick Ubuntu 22.04 LTS, Ubuntu 24.04 LTS, Amazon Linux 2023 or Debian 12 Bookworm.',
        );
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(5, prev + 1));
    }
  };

  const handleBack = () => {
    setErrorMsg('');
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep(currentStep)) return;
    try {
      await onSubmit({
        name: name.trim(),
        environment,
        provider,
        instanceType,
        osImage,
        region,
        diskGb,
        assignPublicIp,
        keyName,
        subnetId: subnetId.trim(),
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to provision instance. Please try again.');
    }
  };

  const providerInfo = PROVIDER_INFO[provider];

  return createPortal(
    <div
      className="fixed inset-0 bg-slate-900/60 dark:bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        className="bg-white dark:bg-[#0F2038] border border-slate-200 dark:border-slate-800 w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-fadeIn"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Server className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Provision Compute Instance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Every option below is served by the backend — nothing is hardcoded in the console
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={loading}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper Bar */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between overflow-x-auto gap-2">
          {STEPS.map((s) => (
            <div key={s.id} className="flex items-center gap-2 shrink-0">
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  currentStep === s.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : currentStep > s.id
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {currentStep > s.id ? <Check className="w-3.5 h-3.5" /> : s.id}
              </div>
              <span
                className={`text-xs font-medium hidden sm:inline ${
                  currentStep === s.id ? 'text-slate-900 dark:text-white font-bold' : 'text-slate-500'
                }`}
              >
                {s.name}
              </span>
              {s.id < STEPS.length && <ChevronRight className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />}
            </div>
          ))}
        </div>

        {/* Form Content Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {catalogError && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 text-xs flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {catalogError}
              </span>
              <button type="button" onClick={loadCatalogs} className="font-bold underline cursor-pointer">
                Retry
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* STEP 1: Basic Configuration */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Instance Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. web-api-prod-01"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                  autoFocus
                />
                <p className="text-[11px] text-slate-500 mt-1">Unique identifier within this cloud project.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Environment Stage
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['development', 'staging', 'production'] as const).map((env) => (
                    <button
                      key={env}
                      type="button"
                      onClick={() => setEnvironment(env)}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold capitalize transition-all cursor-pointer ${
                        environment === env
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {env}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Recorded as a tag on the resource for grouping.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Compute Engine & Provider
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(Object.keys(PROVIDER_INFO) as Array<'sandbox' | 'docker' | 'aws'>).map((p) => {
                    const info = PROVIDER_INFO[p];
                    const active = provider === p;
                    const activeClass =
                      p === 'sandbox'
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 ring-1 ring-emerald-500/30'
                        : p === 'docker'
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/30'
                        : 'border-amber-500 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/30';
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setProvider(p)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? activeClass
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <div className="font-bold text-xs flex items-center justify-between gap-1">
                          <span>{info.label}</span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/60 dark:bg-black/30 font-mono">
                            {info.tag}
                          </span>
                        </div>
                        <p className="text-[10px] mt-1 opacity-80 leading-tight">{info.blurb}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Cloud Region
                </label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                >
                  {regions.length === 0 && <option value="">No regions returned by the backend</option>}
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} — {r.name}
                    </option>
                  ))}
                </select>
                {provider === 'aws' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Mapped to the matching real AWS region when the EC2 call is made.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: Compute Resources & Storage */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Instance Size & Spec
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {instanceTypes.map((spec) => (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => setInstanceType(spec.id)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        instanceType === spec.id
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <div className="flex justify-between items-center font-bold text-xs">
                        <span>{spec.id}</span>
                        <span className="font-mono">{spec.price_hr}/hr</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {spec.vcpus} vCPU • {spec.ram_gb * 1024 >= 1024 ? `${spec.ram_gb} GB` : `${Math.round(spec.ram_gb * 1024)} MB`} RAM
                      </div>
                    </button>
                  ))}
                  {instanceTypes.length === 0 && (
                    <span className="text-[11px] text-slate-400">No instance sizes returned by the backend.</span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Operating System Image
                </label>
                <select
                  value={osImage}
                  onChange={(e) => setOsImage(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                >
                  {osImages.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.id}
                      {provider === 'aws' && !img.aws_ami ? ' — no AWS AMI mapping' : ''}
                    </option>
                  ))}
                </select>
                {provider === 'aws' && selectedImage && !selectedImage.aws_ami && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                    The AWS driver has no AMI mapping for this image, so launching on AWS will fail honestly.
                    Choose an image that resolves to a real AMI.
                  </p>
                )}
              </div>

              <div>
                <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  <span>Root Disk Size</span>
                  <span className="font-mono text-blue-600 dark:text-blue-400">{diskGb} GB</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={500}
                  step={1}
                  value={diskGb}
                  onChange={(e) => setDiskGb(Number(e.target.value))}
                  className="w-full accent-blue-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                  <span>8 GB</span>
                  <span>500 GB</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Recorded on the instance. The provider creates the volume at its own default size.
                </p>
              </div>
            </div>
          )}

          {/* STEP 3: Networking */}
          {currentStep === 3 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Existing Subnet ID (optional)
                </label>
                <input
                  type="text"
                  value={subnetId}
                  onChange={(e) => setSubnetId(e.target.value)}
                  placeholder="subnet-0123456789abcdef0"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Passed to the provider as the launch subnet. Leave empty to use the account default.
                  {provider !== 'aws' && ' Ignored by local providers.'}
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                    Request a Public IPv4 Address
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Whether the provider is asked to assign a public IP on launch.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={assignPublicIp}
                  onChange={(e) => setAssignPublicIp(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* STEP 4: Access (SSH key pair) */}
          {currentStep === 4 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  SSH Key Pair
                </label>
                <select
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                >
                  <option value="">None — no key registered at the provider</option>
                  {keypairs.map((k) => (
                    <option key={k.id} value={k.name}>
                      {k.name} ({k.fingerprint.slice(0, 24)}...)
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  The public key is imported to the provider (AWS ImportKeyPair) and set as the instance KeyName.
                  {provider === 'aws' && !keyName && ' Without a key pair you will not be able to SSH into the instance.'}
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-blue-500" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Create a key pair</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="e.g. prod-web-key"
                    className="flex-1 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={createKeyPair}
                    disabled={keyBusy}
                    className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                  >
                    {keyBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                    Generate
                  </button>
                </div>
                {keyError && <p className="text-[11px] text-rose-600 dark:text-rose-400">{keyError}</p>}
              </div>

              {createdKey && (
                <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-xl space-y-2">
                  <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    Key pair '{createdKey.name}' generated. Provider registration: {createdKey.provider_status}
                  </p>
                  {createdKey.provider_status !== 'AVAILABLE' && createdKey.provider_status !== 'NOT_REQUESTED' && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      {createdKey.provider_detail?.message ||
                        createdKey.provider_detail?.error ||
                        'The key was generated locally but is not registered with the provider yet.'}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Download the private key now — it is shown only once.
                  </p>
                  <textarea
                    readOnly
                    value={createdKey.private_key}
                    className="w-full h-24 p-2 text-[10px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => downloadPrivateKey(createdKey)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Download .pem
                    </button>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(createdKey.private_key)}
                      className="px-3 py-1.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </button>
                  </div>
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                Auto-suspend policies are not implemented by the backend, so no scheduling option is offered here.
              </div>
            </div>
          )}

          {/* STEP 5: Review */}
          {currentStep === 5 && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5 text-xs">
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500">Instance Name:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{name}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500">Provider Engine:</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono">{providerInfo.label}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500">Spec / Size:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {instanceType}
                    {selectedType ? ` (${selectedType.vcpus} vCPU, ${selectedType.ram_gb} GB RAM)` : ''}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500">OS Image:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{osImage}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500">Region:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{region}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500">Subnet:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {subnetId.trim() || 'provider default'}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500">Root Disk:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{diskGb} GB</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">SSH Key Pair:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{keyName || 'none'}</span>
                </div>
              </div>

              <div className="p-4 bg-gradient-to-br from-blue-500/5 via-slate-50 dark:via-slate-900 to-slate-100 dark:to-slate-950 border border-blue-500/20 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" /> Catalog Rate
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-black text-slate-900 dark:text-white font-mono">
                    {selectedType ? `${selectedType.price_hr}/hr` : 'not available'}
                  </span>
                  {selectedType && (
                    <span className="text-[11px] text-slate-500 font-mono">
                      ≈ {monthlyFromRate(selectedType.price_hr)} per 730 h
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-500">
                  Rate from the platform's instance catalog. Provider-side charges are billed by the cloud account itself.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Action Buttons */}
        <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between shrink-0">
          {currentStep > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              disabled={loading}
              className="px-4 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Back
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
          )}

          {currentStep < 5 ? (
            <button
              type="button"
              onClick={handleNext}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-600/20 transition-all cursor-pointer flex items-center gap-1.5"
            >
              Next Step <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-lg shadow-emerald-600/25 transition-all cursor-pointer flex items-center gap-2"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Provisioning Instance...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Launch Instance</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
