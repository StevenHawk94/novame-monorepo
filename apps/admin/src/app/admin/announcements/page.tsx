'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import type { Announcement, AnnouncementPlatform, AnnouncementTargeting, AnnouncementVersionOperator } from '@novame/core/types';
import { apiClient } from '@/lib/api-client';
import { announcementTargeting } from '@/lib/announcement-fields';
import { prepareAnnouncementImage } from '@/lib/announcement-image';

type AnnouncementForm = {
  title: string;
  content: string;
  button_text: string;
  action_url: string;
  type: string;
  target_users: string;
  end_at: string;
  mode: AnnouncementTargeting['mode'];
  platform: 'all' | AnnouncementPlatform;
  operator: '' | AnnouncementVersionOperator;
  version: string;
  ios: string;
  android: string;
  iosUrl: string;
  androidUrl: string;
};

const EMPTY_FORM: AnnouncementForm = {
  title: '', content: '', button_text: 'Let’s Burrow!', action_url: '',
  type: 'info', target_users: 'all', end_at: '', mode: 'announcement',
  platform: 'all', operator: '', version: '', ios: '', android: '', iosUrl: '', androidUrl: '',
};
const PLATFORM_LABELS = { all: '全部平台', ios: 'iOS', android: 'Android' };
const STORE_LABELS = { ios: 'App Store', android: 'Google Play' };
const PLATFORMS = ['ios', 'android'] as const;
const VERSION_LABELS = { lt: '低于', lte: '低于或等于', gt: '高于', gte: '高于或等于' };
const FIELD_STYLE = 'w-full px-3 py-2 border rounded-lg';

function formTargeting(form: AnnouncementForm): AnnouncementTargeting {
  if (form.mode === 'optional_update') {
    return {
      mode: form.mode,
      targetVersions: Object.fromEntries(PLATFORMS.filter(platform => form[platform].trim()).map(platform => [platform, form[platform].trim()])),
    };
  }
  const urls = { ios: form.iosUrl.trim(), android: form.androidUrl.trim() };
  return {
    mode: form.mode,
    platform: form.platform,
    ...(form.operator ? { version: { operator: form.operator, value: form.version.trim() } } : {}),
    urls: Object.fromEntries(PLATFORMS.filter(platform => (form.platform === 'all' || form.platform === platform) && urls[platform]).map(platform => [platform, urls[platform]])),
  };
}

function audienceLabel(targeting?: AnnouncementTargeting | null) {
  if (targeting?.mode === 'optional_update') {
    return PLATFORMS.filter(platform => targeting.targetVersions[platform])
      .map(platform => `${PLATFORM_LABELS[platform]} 低于 ${targeting.targetVersions[platform]} → ${STORE_LABELS[platform]}`)
      .join(' · ') || '待设置目标版本';
  }
  if (!targeting) return '全部平台 · 不限版本';
  return `${PLATFORM_LABELS[targeting.platform]} · ${targeting.version ? `${VERSION_LABELS[targeting.version.operator]} ${targeting.version.value}` : '不限版本'}`;
}

const TYPES = [
  { value: 'info', label: 'ℹ️ 信息' },
  { value: 'update', label: '🆕 更新' },
  { value: 'promotion', label: '🎉 活动' },
  { value: 'warning', label: '⚠️ 警告' },
];

const TARGETS = [
  { value: 'all', label: '所有用户' },
  { value: 'free', label: '仅免费用户' },
  { value: 'paid', label: '仅付费用户' },
];

const TYPE_STYLES: Record<string, string> = {
  info: 'bg-blue-100 text-blue-700',
  update: 'bg-green-100 text-green-700',
  promotion: 'bg-purple-100 text-purple-700',
  warning: 'bg-amber-100 text-amber-700',
};

const TYPE_LABELS: Record<string, string> = {
  info: '信息',
  update: '更新',
  promotion: '活动',
  warning: '警告',
};

const TARGET_LABELS: Record<string, string> = {
  all: '所有用户',
  free: '免费用户',
  paid: '付费用户',
};

export default function AdminAnnouncements() {
  const router = useRouter();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<AnnouncementForm>(EMPTY_FORM);
  const [adding, setAdding] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const optionalUpdate = form.mode === 'optional_update';
  const targeting = formTargeting(form);

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreview.startsWith('blob:')) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const resetComposer = () => {
    setShowAdd(false);
    setForm(EMPTY_FORM);
    setImageFile(null);
    setImagePreview('');
  };

  const handleImageChange = (file: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      alert('仅支持 PNG、JPG 或 WEBP 图片');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert('图片不能超过 8 MB');
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<{ success?: boolean; announcements?: Announcement[] }>('/api/admin/announcements');
      if (data.success && data.announcements) setAnnouncements(data.announcements);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  const handleToggle = async (id: string, isActive: boolean) => {
    try {
      const data = await apiClient.patch<{ success?: boolean }>('/api/admin/announcements', { id, is_active: !isActive });
      if (data.success) load();
    } catch {
      alert('操作失败');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('确定删除这条公告？')) return;
    try {
      const data = await apiClient.delete<{ success?: boolean }>(`/api/admin/announcements?id=${id}`);
      if (data.success) load();
    } catch {
      alert('删除失败');
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim() || (!optionalUpdate && !form.button_text.trim()) || !imageFile) {
      alert('请填写标题、上传图片、详情文字和按钮文字');
      return;
    }
    try { announcementTargeting(targeting); }
    catch (error) { alert(error instanceof Error ? error.message : '投放条件无效'); return; }
    if(!optionalUpdate && form.action_url.trim()){
      try{const url=new URL(form.action_url.trim());if(url.protocol!=='https:'||url.username||url.password)throw Error();}
      catch{alert('跳转链接须为有效的 HTTPS 地址');return;}
    }
    setAdding(true);
    try {
      const displayImage = await prepareAnnouncementImage(imageFile);
      const presign = await apiClient.post<{
        success?: boolean;
        uploadUrl?: string;
        publicUrl?: string;
        contentType?: string;
      }>('/api/admin/announcements/presign', { contentType: displayImage.type });
      if (!presign.success || !presign.uploadUrl || !presign.publicUrl) {
        throw new Error('Unable to prepare upload');
      }
      const uploaded = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': presign.contentType || displayImage.type },
        body: displayImage,
      });
      if (!uploaded.ok) throw new Error(`Upload failed (${uploaded.status})`);

      const data = await apiClient.post<{ success?: boolean }>('/api/admin/announcements', {
        title: form.title,
        content: form.content,
        button_text: form.button_text,
        action_url: form.action_url,
        type: form.type,
        target_users: form.target_users,
        end_at: form.end_at,
        targeting,
        image_url: presign.publicUrl,
      });
      if (data.success) {
        resetComposer();
        load();
        alert('公告创建成功！');
      } else alert('创建失败');
    } catch {
      alert('创建失败');
    }
    setAdding(false);
  };

  return (
    <div>
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={() => router.push('/admin')}
          className="text-gray-500 hover:text-gray-700"
        >
          ← 返回
        </button>
        <h1 className="text-xl font-bold">📢 通知公告</h1>
      </div>

      <div className="bg-white rounded-2xl p-4 shadow-sm mb-6 flex flex-wrap gap-4 items-center justify-between">
        <div>
          <p className="text-gray-600">用户打开 App 时会看到活跃的公告弹窗</p>
          <p className="text-sm text-gray-400">每个用户只会看到一次（关闭后不再显示）</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700"
        >
          + 新建公告
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-8 h-8 border-2 border-gray-200 border-t-purple-500 rounded-full animate-spin" />
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <div key={a.id} className="bg-white rounded-2xl p-5 shadow-sm">
              <div className="flex justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-3">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-medium ${
                        TYPE_STYLES[a.type] || TYPE_STYLES.info
                      }`}
                    >
                      {a.targeting?.mode === 'optional_update' ? '可跳过升级提醒' : TYPE_LABELS[a.type] || a.type}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-medium ${
                        a.is_active
                          ? 'bg-green-100 text-green-700'
                          : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {a.is_active ? '✓ 活跃' : '已暂停'}
                    </span>
                    <span className="text-xs text-gray-400">
                      目标: {TARGET_LABELS[a.target_users] || a.target_users}
                    </span>
                  </div>
                  <h3 className="font-bold text-gray-900 text-lg mb-2">
                    {a.title}
                  </h3>
                  {a.image_url && (
                    <img
                      src={a.image_url}
                      alt={a.title}
                      className="w-full max-w-sm aspect-square object-contain rounded-xl bg-amber-50 mb-3"
                    />
                  )}
                  <p className="text-gray-600 whitespace-pre-wrap">{a.content}</p>
                  <p className="text-sm text-gray-500 mt-2">{audienceLabel(a.targeting)}</p>
                  <p className="text-sm text-gray-500 mt-1">
                    {a.targeting?.mode === 'optional_update'
                      ? 'Update now · 打开对应平台的商店'
                      : `按钮：${a.button_text || 'Continue'} · 通用动作：${a.action_url || '关闭公告'}`}
                  </p>
                  {a.targeting?.mode === 'announcement' && PLATFORMS.map(platform => {
                    const url = a.targeting?.mode === 'announcement' ? a.targeting.urls?.[platform] : undefined;
                    return url ? <p key={platform} className="text-sm text-gray-500 break-all">{PLATFORM_LABELS[platform]} 链接 · {url}</p> : null;
                  })}
                  <div className="flex gap-4 mt-3 text-xs text-gray-400">
                    <span>创建: {new Date(a.created_at).toLocaleDateString()}</span>
                    {a.end_at && (
                      <span>截止: {new Date(a.end_at).toLocaleDateString()}</span>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-2 shrink-0">
                  <button
                    onClick={() => handleToggle(a.id, a.is_active)}
                    className={`px-3 py-2 rounded-lg text-sm ${
                      a.is_active
                        ? 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        : 'bg-green-100 text-green-700 hover:bg-green-200'
                    }`}
                  >
                    {a.is_active ? '⏸️ 暂停' : '▶️ 启用'}
                  </button>
                  <button
                    onClick={() => handleDelete(a.id)}
                    className="px-3 py-2 bg-red-50 text-red-600 rounded-lg text-sm hover:bg-red-100"
                  >
                    🗑️ 删除
                  </button>
                </div>
              </div>
            </div>
          ))}
          {!announcements.length && (
            <div className="text-center py-12 text-gray-400">
              <p className="text-4xl mb-2">📢</p>
              <p>还没有公告</p>
            </div>
          )}
        </div>
      )}

      {/* 添加弹窗 */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-auto">
            <div className="p-5 border-b flex justify-between items-center">
              <h2 className="text-lg font-bold">新建公告</h2>
              <button
                onClick={resetComposer}
                className="text-gray-400 hover:text-gray-600 text-xl"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleAdd} className="p-5 space-y-4">
              <label className="block text-sm font-medium">
                公告用途
                <select value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value as AnnouncementForm['mode'] })} className={FIELD_STYLE}>
                  <option value="announcement">普通公告</option>
                  <option value="optional_update">可跳过升级提醒</option>
                </select>
              </label>
              {optionalUpdate ? (
                <fieldset className="rounded-lg border p-3 space-y-2">
                  <legend className="px-1 text-sm font-medium">目标版本</legend>
                  <div className="grid grid-cols-2 gap-3">
                    {PLATFORMS.map(platform => (
                      <label key={platform} className="text-sm">
                        {PLATFORM_LABELS[platform]}
                        <input value={form[platform]} onChange={e => setForm({ ...form, [platform]: e.target.value })} placeholder="例如 1.0.35" maxLength={32} className={FIELD_STYLE}/>
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-gray-500">仅提醒低于目标版本的设备。平台留空即不投放，发布前请确认目标版本已可下载。</p>
                </fieldset>
              ) : (
                <fieldset className="rounded-lg border p-3 space-y-2">
                  <legend className="px-1 text-sm font-medium">平台与版本</legend>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-sm">
                      平台
                      <select value={form.platform} onChange={e => setForm({ ...form, platform: e.target.value as AnnouncementForm['platform'] })} className={FIELD_STYLE}>
                        {Object.entries(PLATFORM_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <label className="text-sm">
                      版本条件
                      <select value={form.operator} onChange={e => setForm({ ...form, operator: e.target.value as AnnouncementForm['operator'] })} className={FIELD_STYLE}>
                        <option value="">不限版本</option>
                        {Object.entries(VERSION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                  </div>
                  {form.operator && <label className="block text-sm">
                    比较版本号
                    <input required value={form.version} onChange={e => setForm({ ...form, version: e.target.value })} placeholder="例如 1.0.35" maxLength={32} className={FIELD_STYLE}/>
                  </label>}
                </fieldset>
              )}
              <div>
                <label className="block text-sm font-medium mb-1">标题 *</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="例如：Welcome to Visdom!"
                  maxLength={120}
                  className="w-full px-3 py-2 border rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">公告图片 *</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleImageChange(e.target.files?.[0] ?? null)}
                  className="w-full px-3 py-2 border rounded-lg bg-white"
                  required
                />
                <p className="text-xs text-gray-400 mt-1">PNG / JPG / WEBP，最大 8 MB</p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">详情文字 *</label>
                <textarea
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  placeholder="图片下方展示的公告详情..."
                  rows={4}
                  maxLength={2000}
                  className="w-full px-3 py-2 border rounded-lg resize-none"
                  required
                />
              </div>
              {!optionalUpdate && <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium mb-1">按钮文字 *</label>
                <input required maxLength={60} value={form.button_text} onChange={e=>setForm({...form,button_text:e.target.value})} className="w-full px-3 py-2 border rounded-lg"/>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">跳转链接（可选，仅 HTTPS）</label>
                <input type="url" maxLength={2048} placeholder="https://..." value={form.action_url} onChange={e=>setForm({...form,action_url:e.target.value})} className="w-full px-3 py-2 border rounded-lg"/>
                <p className="text-xs text-gray-500 mt-1">优先使用平台专属链接，其次使用通用链接。两处均留空时，点击按钮关闭公告。</p>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">平台专属链接（可选）</summary>
                {PLATFORMS.filter(platform => form.platform === 'all' || form.platform === platform).map(platform => {
                  const field = platform === 'ios' ? 'iosUrl' : 'androidUrl';
                  return <label key={platform} className="block mt-2">
                    {PLATFORM_LABELS[platform]} 链接
                    <input type="url" maxLength={2048} placeholder="https://..." value={form[field]} onChange={e => setForm({ ...form, [field]: e.target.value })} className={FIELD_STYLE}/>
                  </label>;
                })}
              </details>
              </div>}
              <div className="grid grid-cols-2 gap-4">
                {!optionalUpdate && <div>
                  <label className="block text-sm font-medium mb-1">类型</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg"
                  >
                    {TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>}
                <div>
                  <label className="block text-sm font-medium mb-1">目标用户</label>
                  <select
                    value={form.target_users}
                    onChange={(e) =>
                      setForm({ ...form, target_users: e.target.value })
                    }
                    className="w-full px-3 py-2 border rounded-lg"
                  >
                    {TARGETS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  截止日期（可选）
                </label>
                <input
                  type="date"
                  value={form.end_at}
                  onChange={(e) => setForm({ ...form, end_at: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg"
                />
                <p className="text-xs text-gray-400 mt-1">
                  留空则永久显示（直到手动暂停）
                </p>
              </div>

              {/* 预览 */}
              <div>
                <label className="block text-sm font-medium mb-2">预览效果</label>
                <p className="mb-2 text-sm text-gray-600">{audienceLabel(targeting)}</p>
                <div className="rounded-2xl bg-[#542914] p-5 text-center text-white">
                  <div className="text-right text-2xl mb-5">✕</div>
                  <p className="font-bold text-xl mb-4">{form.title || '公告标题'}</p>
                  <div className="aspect-square w-full rounded-xl overflow-hidden border-[10px] border-white bg-white mb-4 flex items-center justify-center">
                    {imagePreview ? (
                      <img src={imagePreview} alt="公告预览" className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-[#9B806B] text-sm">公告图片预览</span>
                    )}
                  </div>
                  <p className="font-semibold whitespace-pre-wrap mb-5">
                    {form.content || '详情文字预览...'}
                  </p>
                  <div className="rounded-xl bg-[#ffc447] py-3 font-bold text-[#49270f]">{optionalUpdate ? 'Update now' : form.button_text || '按钮文字'}</div>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetComposer}
                  className="flex-1 py-3 bg-gray-100 rounded-xl"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="flex-1 py-3 bg-purple-600 text-white rounded-xl disabled:bg-gray-300"
                >
                  {adding ? '创建中...' : '发布公告'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
