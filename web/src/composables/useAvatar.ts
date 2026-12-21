import { reactive } from 'vue'
import { isAuthRole, type AuthRole } from '@/data/accounts'

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl'
export type AvatarPurpose = 'user' | 'child'

export const AVATAR_STORAGE_PREFIX = 'mpe-avatar-v1:'
export const AVATAR_MAX_FILE_BYTES = 5 * 1024 * 1024
export const AVATAR_MAX_DATA_URL_LENGTH = 420_000
export const AVATAR_OUTPUT_SIZE = 256
export const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

const STORAGE_KEYS: Record<AvatarPurpose, string> = {
  user: AVATAR_STORAGE_PREFIX,
  child: 'mpe-child-avatar-v1:'
}

function storageKey(purpose: AvatarPurpose, key: string): string {
  return STORAGE_KEYS[purpose] + key
}

export function isValidAvatarDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (value.length > AVATAR_MAX_DATA_URL_LENGTH) return false
  return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
}

function readStored(purpose: AvatarPurpose, key: string): string | null {
  try {
    const raw = localStorage.getItem(storageKey(purpose, key)) || ''
    return isValidAvatarDataUrl(raw) ? raw : null
  } catch (e) { return null }
}

function initialMap<T extends string>(purpose: AvatarPurpose, keys: readonly T[]): Record<T, string | null> {
  const out = {} as Record<T, string | null>
  for (const key of keys) out[key] = readStored(purpose, key)
  return out
}

const USER_ROLES: readonly AuthRole[] = ['student', 'teacher', 'parent', 'admin']
const CHILD_IDS = ['c1', 'c2']
const userAvatars = reactive<Record<AuthRole, string | null>>(initialMap('user', USER_ROLES))
const childAvatars = reactive<Record<string, string | null>>(initialMap('child', CHILD_IDS))

function syncFromStorage() {
  for (const role of USER_ROLES) userAvatars[role] = readStored('user', role)
  for (const id of CHILD_IDS) childAvatars[id] = readStored('child', id)
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', function (event) {
    if (!event.key) return
    if (event.key.startsWith(AVATAR_STORAGE_PREFIX) || event.key.startsWith(STORAGE_KEYS.child)) syncFromStorage()
  })
}

function setStored(purpose: AvatarPurpose, key: string, value: string | null): void {
  const store = purpose === 'user' ? userAvatars as Record<string, string | null> : childAvatars
  const previous = store[key] ?? null
  if (value === null) {
    store[key] = null
    try { localStorage.removeItem(storageKey(purpose, key)) } catch (e) { /* 隐私模式忽略 */ }
    return
  }
  if (!isValidAvatarDataUrl(value)) throw new Error('头像数据无效，请重新选择图片。')
  store[key] = value
  try {
    localStorage.setItem(storageKey(purpose, key), value)
  } catch (e) {
    store[key] = previous
    throw new Error('浏览器本地存储空间不足，请换一张更小的图片或恢复默认头像。')
  }
}

// 文件头校验：拒绝仅改扩展名或伪造 MIME 的 SVG/HTML/其他内容
export function sniffImageMime(bytes: Uint8Array): (typeof AVATAR_TYPES)[number] | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  return null
}

interface DecodedAvatar { source: CanvasImageSource; width: number; height: number; cleanup: () => void }

async function decodeAvatar(file: File): Promise<DecodedAvatar> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
      if (bitmap.width > 0 && bitmap.height > 0) {
        return { source: bitmap, width: bitmap.width, height: bitmap.height, cleanup: function () { try { bitmap.close() } catch (e) { /* 忽略 */ } } }
      }
      try { bitmap.close() } catch (e) { /* 忽略 */ }
    } catch (e) { /* 回退到 <img> 解码 */ }
  }
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>(function (resolve, reject) {
      const img = new Image()
      img.onload = function () { resolve(img) }
      img.onerror = function () { reject(new Error('图片无法解码，请换一张有效的 PNG、JPG 或 WebP 图片。')) }
      img.src = url
    })
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('图片尺寸无效，请换一张图片。')
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, cleanup: function () { URL.revokeObjectURL(url) } }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

export async function processAvatarFile(file: File): Promise<string> {
  if (!file) throw new Error('请选择一张图片。')
  if (file.size > AVATAR_MAX_FILE_BYTES) throw new Error('图片不能超过 5MB，请压缩后再试。')
  if (file.type && !(AVATAR_TYPES as readonly string[]).includes(file.type)) throw new Error('仅支持 PNG、JPG 或 WebP 图片。')
  let bytes: Uint8Array
  try { bytes = new Uint8Array(await file.arrayBuffer()) } catch (e) { throw new Error('读取图片失败，请重试。') }
  if (!bytes.length || !sniffImageMime(bytes)) throw new Error('文件内容不是有效的 PNG、JPG 或 WebP 图片。')
  const decoded = await decodeAvatar(file)
  try {
    if (decoded.width > 12000 || decoded.height > 12000) throw new Error('图片尺寸过大，请换一张小于 12000 像素的图片。')
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('当前浏览器无法处理图片，请换一个浏览器再试。')
    let size = AVATAR_OUTPUT_SIZE
    let dataUrl = ''
    for (let attempt = 0; attempt < 4; attempt++) {
      canvas.width = size; canvas.height = size
      ctx.clearRect(0, 0, size, size)
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
      const side = Math.min(decoded.width, decoded.height)
      const sx = (decoded.width - side) / 2; const sy = (decoded.height - side) / 2
      ctx.drawImage(decoded.source, sx, sy, side, side, 0, 0, size, size)
      dataUrl = canvas.toDataURL('image/webp', 0.86)
      if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/jpeg', 0.88)
      if (isValidAvatarDataUrl(dataUrl)) break
      size = size === AVATAR_OUTPUT_SIZE ? 208 : size === 208 ? 168 : 128
    }
    if (!isValidAvatarDataUrl(dataUrl)) throw new Error('生成的头像太大，请换一张更简单的图片。')
    return dataUrl
  } finally { decoded.cleanup() }
}

export function useAvatar() {
  return {
    userAvatars,
    childAvatars,
    avatarFor(role: AuthRole): string | null { return isAuthRole(role) ? userAvatars[role] : null },
    childAvatarFor(id: string): string | null { return childAvatars[id] || null },
    setAvatar(role: AuthRole, dataUrl: string): void { if (!isAuthRole(role)) throw new Error('无效的用户角色。'); setStored('user', role, dataUrl) },
    resetAvatar(role: AuthRole): void { if (!isAuthRole(role)) return; setStored('user', role, null) },
    setChildAvatar(id: string, dataUrl: string): void { if (!id) throw new Error('无效的孩子档案。'); setStored('child', id, dataUrl) },
    resetChildAvatar(id: string): void { if (!id) return; setStored('child', id, null) },
    syncFromStorage,
    processAvatarFile
  }
}
