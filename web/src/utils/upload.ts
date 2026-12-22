// 统一文件上传校验：所有端的上传入口共用同一套类型与大小规则。
// 校验通过返回 null，不通过返回可直接展示给用户的中文错误。

export type UploadKind = 'logo' | 'ppt' | 'homework' | 'image' | 'pdf'

export interface UploadRule {
  /** 类型说明，用于错误提示与入口提示文案 */
  label: string
  /** 允许的 MIME 类型 */
  mimes: string[]
  /** 允许的扩展名（无 MIME 或 MIME 为通用二进制时回退判断） */
  exts: string[]
  /** 统一最大字节数（多档大小的类型使用各自分支校验） */
  maxBytes: number
}

const KB = 1024
const MB = 1024 * KB

const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp']
const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp']
const PDF_MIMES = ['application/pdf']
const PDF_EXTS = ['pdf']
const PPT_MIMES = [
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
]
const PPT_EXTS = ['ppt', 'pptx']

export const UPLOAD_RULES: Record<UploadKind, UploadRule> = {
  logo: { label: 'PNG、JPG、WebP 图片', mimes: IMAGE_MIMES, exts: IMAGE_EXTS, maxBytes: 2 * MB },
  ppt: { label: 'PPT、PPTX、PDF 课件', mimes: [...PPT_MIMES, ...PDF_MIMES], exts: [...PPT_EXTS, ...PDF_EXTS], maxBytes: 20 * MB },
  homework: { label: 'JPG、PNG、WebP 图片或 PDF 文件', mimes: [...IMAGE_MIMES, ...PDF_MIMES], exts: [...IMAGE_EXTS, ...PDF_EXTS], maxBytes: 5 * MB },
  image: { label: 'JPG、PNG、WebP 图片', mimes: IMAGE_MIMES, exts: IMAGE_EXTS, maxBytes: 5 * MB },
  pdf: { label: 'PDF 文件', mimes: PDF_MIMES, exts: PDF_EXTS, maxBytes: 10 * MB }
}

/** file input 的 accept 属性建议值 */
export const UPLOAD_ACCEPT: Record<UploadKind, string> = {
  logo: '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp',
  ppt: '.ppt,.pptx,.pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/pdf',
  homework: '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf',
  image: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
  pdf: '.pdf,application/pdf'
}

/** 入口说明文案（与校验规则保持一致） */
export const UPLOAD_HINT: Record<UploadKind, string> = {
  logo: '支持 PNG、JPG、WebP，不超过 2MB',
  ppt: '支持 PPT、PPTX、PDF，不超过 20MB',
  homework: '支持 JPG、PNG、WebP（不超过 5MB）或 PDF（不超过 10MB）',
  image: '支持 JPG、PNG、WebP，不超过 5MB',
  pdf: '支持 PDF，不超过 10MB'
}

const GENERIC_MIMES = ['', 'application/octet-stream']

function extOf(name: string): string {
  const idx = name.lastIndexOf('.')
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : ''
}

function mimeOf(file: File): string {
  return String(file.type || '').toLowerCase().split(';')[0].trim()
}

function typeAllowed(file: File, rule: UploadRule): boolean {
  const mime = mimeOf(file)
  if (!GENERIC_MIMES.includes(mime)) return rule.mimes.includes(mime)
  const ext = extOf(file.name || '')
  return !!ext && rule.exts.includes(ext)
}

function isPdf(file: File): boolean {
  const mime = mimeOf(file)
  if (!GENERIC_MIMES.includes(mime)) return mime === 'application/pdf'
  return extOf(file.name || '') === 'pdf'
}

function sizeText(bytes: number): string {
  return bytes >= MB ? Math.round(bytes / MB) + 'MB' : Math.max(1, Math.round(bytes / KB)) + 'KB'
}

/**
 * 校验待上传文件。
 * @param file 用户选择的文件（File / 浏览器文件对象）
 * @param kind 上传场景：logo（png/jpg/webp ≤2MB）、ppt（ppt/pptx/pdf ≤20MB）、
 *             homework（jpg/png/webp ≤5MB 或 pdf ≤10MB）、image（jpg/png/webp ≤5MB）、pdf（pdf ≤10MB）
 * @returns 合法返回 null；否则返回中文错误提示
 */
export function validateUpload(file: File, kind: UploadKind): string | null {
  if (!file || typeof file !== 'object' || typeof file.size !== 'number') return '请选择要上传的文件。'
  const rule = UPLOAD_RULES[kind as UploadKind]
  if (!rule) return '不支持的上传类型。'

  if (kind === 'homework') {
    if (!typeAllowed(file, rule)) return '作业仅支持 JPG、PNG、WebP 图片或 PDF 文件，请重新选择。'
    if (isPdf(file)) {
      if (file.size > 10 * MB) return '作业 PDF 不能超过 10MB，请压缩后再上传。'
      return null
    }
    if (file.size > 5 * MB) return '作业图片不能超过 5MB，请压缩后再上传。'
    return null
  }

  if (!typeAllowed(file, rule)) {
    if (kind === 'logo') return 'Logo 仅支持 PNG、JPG、WebP 格式的图片，请重新选择。'
    if (kind === 'ppt') return '课件仅支持 PPT、PPTX、PDF 格式，请重新选择。'
    if (kind === 'image') return '仅支持 JPG、PNG、WebP 格式的图片，请重新选择。'
    return '仅支持 PDF 格式的文件，请重新选择。'
  }

  if (file.size > rule.maxBytes) {
    const limit = sizeText(rule.maxBytes)
    if (kind === 'logo') return 'Logo 文件不能超过 ' + limit + '，请压缩后再上传。'
    if (kind === 'ppt') return '课件文件不能超过 ' + limit + '，请压缩后再上传。'
    if (kind === 'image') return '图片不能超过 ' + limit + '，请压缩后再上传。'
    return 'PDF 文件不能超过 ' + limit + '，请压缩后再上传。'
  }

  return null
}

/** 校验并返回错误，供视图直接绑定到字段提示 */
export function uploadError(file: File | null | undefined, kind: UploadKind): string | null {
  if (!file) return '请选择要上传的文件。'
  return validateUpload(file, kind)
}
