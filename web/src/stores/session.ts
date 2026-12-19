import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ChildProfile, Role, UserProfile } from '@/types'
import { isAuthRole } from '@/data/accounts'

// 演示会话：role 只是当前体验的工作台身份，仅存在内存里，不代表登录态。
// 不读取、不写入任何身份凭据；真实身份认证待接入后端 / 学校认证服务。
export const useSession = defineStore('session', function () {
  const role = ref<Role>('student')
  const collapsed = ref<boolean>(localStorage.getItem('mpe-side') === 'c')
  const font = ref<string>(localStorage.getItem('mpe-font') || 'base')
  const motionOff = ref<boolean>(
    localStorage.getItem('mpe-motion') === 'off' ||
    (localStorage.getItem('mpe-motion') === null &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  )

  const users = ref<Record<string, UserProfile>>({
    student: { name: '马小薯', role: '七年级 2 班', avatar: '马' },
    teacher: { name: '王老师', role: '七年级数学', avatar: '王' },
    parent: { name: '马妈妈', role: '马小薯（七年级 2 班）', avatar: '马' },
    admin: { name: '张校长', role: '系统管理员', avatar: '张' }
  })
  const user = computed(function () { return users.value[role.value] || users.value.student })

  const children: ChildProfile[] = [
    { id: 'c1', name: '马小薯', klass: '七年级 2 班', studentNo: '20260702', school: '马铃薯中学', avatar: '薯' },
    { id: 'c2', name: '马小小', klass: '四年级 1 班', studentNo: '20290915', school: '马铃薯小学', avatar: '小' }
  ]
  const childId = ref<string>(localStorage.getItem('mpe-child') || 'c1')
  const child = computed(function () {
    return children.find(function (c) { return c.id === childId.value }) || children[0]
  })

  const classes = ['七年级2班（班主任）', '七年级1班', '七年级3班']
  const klass = ref<string>(localStorage.getItem('mpe-class') || classes[0])

  // 登录/账号设置成功后同步显示名称，让工作台问候语与账号姓名一致。
  function setDisplayName(forRole: Role, name: string) {
    if (!isAuthRole(forRole)) return
    const value = name.trim()
    if (!value) return
    users.value[forRole] = { ...users.value[forRole], name: value, avatar: value.slice(0, 1) || users.value[forRole].avatar }
  }

  // 演示身份切换：只改内存里的角色，不写存储、不产生任何认证凭据。
  function setRole(next: Role) {
    if (isAuthRole(next)) role.value = next
  }

  // 退出演示：回到学生默认身份，并清掉旧版遗留的本地键；不写入任何内容。
  function logout() {
    role.value = 'student'
    try {
      localStorage.removeItem('mpe-auth')
      sessionStorage.removeItem('mpe-auth')
    } catch (e) { /* 隐私模式或存储不可用时忽略 */ }
  }
  function toggleCollapsed() {
    collapsed.value = !collapsed.value
    localStorage.setItem('mpe-side', collapsed.value ? 'c' : '')
  }
  function setFont(f: string) {
    font.value = f
    localStorage.setItem('mpe-font', f)
    applyFont()
  }
  function setMotionOff(v: boolean) {
    motionOff.value = v
    localStorage.setItem('mpe-motion', v ? 'off' : '')
    applyMotion()
  }
  function addChild(c: ChildProfile) {
    if (children.some(function (x) { return x.id === c.id })) return
    children.push(c)
    setChild(c.id)
  }
  function setChild(id: string) {
    childId.value = id
    localStorage.setItem('mpe-child', id)
  }
  function setKlass(k: string) {
    klass.value = k
    localStorage.setItem('mpe-class', k)
  }
  function applyFont() {
    const el = document.documentElement
    if (font.value === 'base') el.removeAttribute('data-font')
    else el.setAttribute('data-font', font.value)
  }
  function applyMotion() {
    document.documentElement.setAttribute('data-motion', motionOff.value ? 'off' : 'on')
  }

  return {
    role, user, users, collapsed, font, motionOff,
    children, childId, child, classes, klass,
    setRole, setDisplayName, logout, toggleCollapsed, setFont, setMotionOff, setChild, addChild, setKlass,
    applyFont, applyMotion
  }
})
