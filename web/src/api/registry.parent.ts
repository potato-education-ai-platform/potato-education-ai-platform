import { register } from './client'
import { aiAssistants } from '@/data/ai'
import { parentProfile } from '@/data/extra'
import { childOf, parentChildren, parentView } from '@/data/parent'
import { pinia } from '@/stores'
import { useSession } from '@/stores/session'
import { applyChildProfileOverrides } from '@/views/parent/parentLocal'

// 家长端接口注册（/v1 前缀；返回结构由 client 统一包装为 code/message/traceId）
// 读接口统一带 childId 参数：只接受已确认孩子（childOf 校验），否则返回 empty 空态负载；
// 写接口做入参校验并持久化到 mockDb（parent.* 前缀），刷新后可恢复。
export function setupParentApi() {
  // 启动时把本机保存的孩子资料覆盖同步到会话孩子列表（切换器 / 顶栏 / 各屏标题共用）
  try { applyChildProfileOverrides(useSession(pinia).children) } catch (e) { /* 忽略 */ }
  register('/v1/parent/assistant', function () { return aiAssistants.parent })

  // 个人中心：消息提醒开关取自 mockDb 持久化值，孩子列表只返回已确认孩子（不含伪造的孩子）
  register('/v1/parent/profile', function () {
    const saved = parentView.notifyState()
    return {
      ...parentProfile,
      settings: parentProfile.settings.map(function (s) {
        return { ...s, on: typeof saved[s.key] === 'boolean' ? saved[s.key] : s.on }
      }),
      children: parentChildren.map(function (c, i) {
        return { id: c.id, name: c.name, klass: c.klass, avatar: c.avatar, main: i === 0, tags: ['已确认'] }
      })
    }
  })

  register('/v1/parent/home', function (params) { return parentView.home(childOf(params)) })
  register('/v1/parent/report', function (params) {
    const range = params && typeof params.range === 'string' ? params.range : 'term'
    return parentView.report(childOf(params), range)
  })
  register('/v1/parent/schedule', function (params) { return parentView.schedule(childOf(params)) })
  register('/v1/parent/portfolio', function (params) { return parentView.portfolio(childOf(params)) })
  register('/v1/parent/messages', function (params) { return parentView.messages(childOf(params)) })
  register('/v1/parent/fees', function (params) {
    return parentView.fees(childOf(params), !!(params && params.paid === true))
  })
  register('/v1/parent/health', function (params) { return parentView.health(childOf(params)) })
  register('/v1/parent/safety', function (params) { return parentView.safety(childOf(params)) })
  register('/v1/parent/education', function () { return parentView.education() })
  register('/v1/parent/children', function (params) { return parentView.children(childOf(params)) })

  // 写操作（apiPost，调用方每次操作生成新的 Idempotency-Key）
  register('/v1/parent/leave', function (body) { return parentView.submitLeave(body) })
  register('/v1/parent/settings/save', function (body) { return parentView.saveSettings(body) })
  register('/v1/parent/fees/pay', function (body) { return parentView.payOrder(body) })
  register('/v1/parent/messages/send', function (body) { return parentView.sendMessage(body) })
  register('/v1/parent/messages/meeting', function (body) { return parentView.replyMeeting(body) })
  register('/v1/parent/health/counsel', function (body) { return parentView.bookCounsel(body) })
  register('/v1/parent/notify', function (body) { return parentView.saveNotifySettings(body) })

  // 绑定孩子：先获取验证码，再提交绑定；返回 pending 负载，由 session.addPendingChild 持久化（不切换当前孩子）
  register('/v1/parent/children/code', function (body) { return parentView.bindChildCode(body) })
  register('/v1/parent/children/bind', function (body) { return parentView.bindChild(body) })
}
