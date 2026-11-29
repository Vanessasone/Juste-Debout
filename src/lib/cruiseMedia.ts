import type { ImagePickerAsset } from 'expo-image-picker';
import { supabase } from '@/lib/supabase';

export const mediaCategories = {
  food: ['Food', 'Food'],
  visit: ['Visites', 'Sightseeing'],
  lifestyle: ['Lifestyle', 'Lifestyle'],
  portrait: ['Portraits', 'Portraits'],
  dance: ['Danse', 'Dance'],
  behind_scenes: ['Coulisses', 'Behind the scenes'],
  other: ['Autre', 'Other'],
} as const;
export type MediaCategory = keyof typeof mediaCategories;
export type MediaSection = 'land' | 'sea';
export type CruiseMediaRow = {
  id: string; segment: MediaSection; category: MediaCategory; file_name: string;
  mime_type: string; created_at: string; ready_at: string | null;
  consent_version: number | null; gallery_shared_at: string | null;
};
export type CruiseMediaAsset = File | Pick<ImagePickerAsset, 'uri' | 'fileName' | 'fileSize' | 'mimeType'>;
export const mediaBucket = 'cruise-submissions';
const fields = 'id,segment,category,file_name,mime_type,created_at,ready_at,consent_version,gallery_shared_at';
const maxBytes = 50 * 1024 * 1024;
const formats: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
};
const extensions: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic',
  heif: 'image/heif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
};

export async function uploadCruiseMedia(asset: CruiseMediaAsset, edition: string, section: MediaSection, category: MediaCategory, consent: boolean, gallery: boolean) {
  const native = 'uri' in asset ? asset : undefined;
  const file = 'uri' in asset ? undefined : asset;
  const original = (file?.name ?? native?.fileName) || '';
  const extension = (original || native?.uri.split('?')[0] || '').split('.').pop()?.toLowerCase() || '';
  const hinted = (file?.type ?? native?.mimeType) || '';
  const mime = Object.hasOwn(formats, hinted) ? hinted : (Object.hasOwn(extensions, extension) ? extensions[extension] : '');
  if (!mime) throw new Error('format');
  const sharePhoto = gallery && mime.startsWith('image/');
  if (!consent && !sharePhoto) throw new Error('video_gallery');
  const size = file?.size ?? native?.fileSize;
  if (size !== undefined && size > maxBytes) throw new Error('size');
  const data = file ?? (native && await fetch(native.uri).then(response => {
    if (!response.ok) throw new Error('upload');
    return response.arrayBuffer();
  }));
  if (!data) throw new Error('upload');
  const bytes = 'size' in data ? data.size : data.byteLength;
  if (!bytes || bytes > maxBytes) throw new Error(bytes ? 'size' : 'upload');
  const name = (original.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]/gu, '_').trim().slice(0, 115) || 'Cruise') + '.' + formats[mime];
  const start = await supabase.rpc('cruise_media_begin_v2', { edition, section, theme: category, filename: name, mime, consent, gallery: sharePhoto });
  if (start.error || typeof start.data !== 'string') throw new Error('upload');
  const uploaded = await supabase.storage.from(mediaBucket).upload(start.data, data, { contentType: mime, upsert: false, cacheControl: '0' });
  if (uploaded.error) throw new Error('upload');
  await finishCruiseMedia(start.data);
}

export async function finishCruiseMedia(id: string) {
  const { data, error } = await supabase.rpc('cruise_media_finish', { submission: id });
  if (error || data !== true) throw new Error('upload');
}

export async function withdrawCruiseMedia(id: string) {
  const { data, error } = await supabase.rpc('cruise_media_withdraw', { submission: id });
  if (error || data !== true) throw new Error('withdraw');
  const deletion = await supabase.storage.from(mediaBucket).remove([id]);
  return !deletion.error;
}

export async function listCruiseMedia(edition: string, options: { owner?: string; category?: MediaCategory; section?: MediaSection; offset?: number } = {}) {
  let request = supabase.from('cruise_media_submissions').select(fields).eq('edition_id', edition).is('withdrawn_at', null);
  request = options.owner ? request.eq('owner_id', options.owner) : request.not('ready_at', 'is', null).not('consent_version', 'is', null);
  if (options.category) request = request.eq('category', options.category);
  if (options.section) request = request.eq('segment', options.section);
  const offset = options.offset ?? 0;
  const { data, error } = await request.order('created_at', { ascending: false }).order('id').range(offset, offset + 24);
  if (error) throw error;
  return data as CruiseMediaRow[];
}

export async function cruiseMediaFile(row: CruiseMediaRow, download: boolean) {
  const { data, error } = await supabase.storage.from(mediaBucket).createSignedUrl(row.id, 60, download ? { download: row.file_name } : undefined);
  if (error || !data?.signedUrl) throw new Error('download');
  return data.signedUrl;
}

export async function setCruisePhotoGallery(id: string, share: boolean) {
  const { data, error } = await supabase.rpc('cruise_media_set_gallery', { submission: id, share });
  if (error || data !== true) throw new Error('gallery');
}

export type CruiseGalleryPhoto = { id: string; segment: MediaSection; category: MediaCategory; shared_at: string };
export async function listCruiseGallery(edition: string, category?: MediaCategory, section?: MediaSection, cursor?: CruiseGalleryPhoto) {
  const { data, error } = await supabase.rpc('cruise_gallery_photos', {
    edition, theme: category ?? null, section: section ?? null,
    before_at: cursor?.shared_at ?? null, before_id: cursor?.id ?? null,
  });
  if (error) throw error;
  const photos = data as CruiseGalleryPhoto[];
  const page = photos.slice(0, 8);
  if (!page.length) return { page: [], more: false };
  const links = await supabase.storage.from(mediaBucket).createSignedUrls(page.map(photo => photo.id), 120);
  if (links.error) throw links.error;
  return { page: page.map(photo => ({ ...photo, url: links.data.find(link => link.path === photo.id)?.signedUrl || '' })), more: photos.length > page.length };
}

export async function getCruiseGalleryPhotoUrl(id: string) {
  const { data, error } = await supabase.storage.from(mediaBucket).createSignedUrl(id, 120);
  if (error || !data?.signedUrl) throw new Error('photo');
  return data.signedUrl;
}
