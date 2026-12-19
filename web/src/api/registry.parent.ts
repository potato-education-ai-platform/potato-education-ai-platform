import { register } from './client'
import { aiAssistants } from '@/data/ai'
import { parentProfile } from '@/data/extra'
import { childOf, parentView } from '@/data/parent'

// 家长端接口注册（/v1 前缀；返回结构由 client 统一包装为 code/message/traceId）
// 读接口统一带 childId 参数：切换「当前孩子」后各屏数据随之变化
export function setupParentApi() {
  register('/v1/parent/assistant', function () { return aiAssistants.parent })
  register('/v1/parent/profile', function () { return parentProfile })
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

  // 写操作（apiPost，带幂等键）
  register('/v1/parent/leave', function (body) { return parentView.submitLeave(body) })
  register('/v1/parent/settings/save', function (body) { return parentView.saveSettings(body) })
  register('/v1/parent/fees/pay', function (body) { return parentView.payOrder(body) })
  register('/v1/parent/messages/send', function (body) { return parentView.sendMessage(body) })
  register('/v1/parent/messages/meeting', function (body) { return parentView.replyMeeting(body) })
  register('/v1/parent/health/counsel', function (body) { return parentView.bookCounsel(body) })
  register('/v1/parent/children/bind', function (body) { return parentView.bindChild(body) })
}
