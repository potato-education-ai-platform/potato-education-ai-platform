// 补齐「待设计」三屏的演示数据（家校沟通 / 家长个人中心 / 管理端班级管理）
// 说明：单独成文件，避免与各端主数据文件互相覆盖

export const studentMessages = {
  contacts: [
    { id: 'c1', name: '王老师', role: '班主任 · 数学', avatar: '王', unread: 2, last: '这周的作业完成得不错，继续保持。', time: '10:24', online: true },
    { id: 'c2', name: '李老师', role: '语文老师', avatar: '李', unread: 0, last: '作文《秋日的校园》可以再补一段景物描写。', time: '昨天', online: true },
    { id: 'c3', name: 'Miss Chen', role: '英语老师', avatar: 'C', unread: 1, last: 'Unit 5 的单词明天课上听写，记得复习。', time: '昨天', online: false },
    { id: 'c4', name: '七年级 2 班 · 家长群', role: '班级群', avatar: '群', unread: 5, last: '【通知】下周三下午家长会，请准时参加。', time: '周一', online: false }
  ],
  notices: [
    { id: 'n1', title: '秋季家长会安排', from: '王老师', time: '今天 09:10', tag: { text: '重要', tone: 'warn' }, body: '下周三 16:30 在七年级 2 班教室召开家长会，请家长准时参加。' },
    { id: 'n2', title: '本周数学作业调整', from: '王老师', time: '昨天 18:02', tag: { text: '学习', tone: 'info' }, body: '本周末作业调整为函数专题练习，已在作业模块发布。' },
    { id: 'n3', title: '流感高发期提醒', from: '校医务室', time: '周一 08:00', tag: { text: '健康', tone: 'ok' }, body: '近期流感高发，请注意孩子作息与手部卫生。' }
  ],
  quickReplies: ['收到，谢谢老师', '老师辛苦了', '我今天培优课请假', '孩子作业已完成']
}

export const parentProfile = {
  account: { name: '马妈妈', phone: '139****5678', relation: '母亲', joined: '2024-09', avatar: '马' },
  stats: [
    { label: '已绑定孩子', value: '2', unit: '位' },
    { label: '本学期沟通', value: '18', unit: '次' },
    { label: '缴费订单', value: '6', unit: '笔' }
  ],
  children: [
    { id: 'k1', name: '马小薯', klass: '七年级 2 班', avatar: '马', main: true, tags: ['主账号', '已开通 AI 学伴'] },
    { id: 'k2', name: '马小豆', klass: '三年级 1 班', avatar: '豆', main: false, tags: ['已开通成长档案'] }
  ],
  settings: [
    { key: 'notice', label: '作业与考勤提醒', desc: '首页展示作业截止、到校考勤与异常离校信息', on: true },
    { key: 'report', label: '每周学情周报', desc: '每周日生成上周学习概览', on: true },
    { key: 'fee', label: '缴费到期提醒', desc: '订单到期前 3 天在首页提示', on: true },
    { key: 'marketing', label: '课程推荐消息', desc: '展示新课程与活动推荐', on: false }
  ],
  services: [
    { label: '绑定新孩子', icon: 'users', desc: '使用孩子学号与学校编码绑定' },
    { label: '账号与安全', icon: 'shield', desc: '修改手机号、登录密码' },
    { label: '发票抬头', icon: 'file-text', desc: '管理常用开票信息' },
    { label: '帮助与反馈', icon: 'message', desc: '常见问题、提交反馈' }
  ]
}

export const adminClasses = {
  stats: [
    { label: '班级总数', value: '36', unit: '个', icon: 'grid' },
    { label: '在读学生', value: '3,240', unit: '人', icon: 'users' },
    { label: '平均班额', value: '90', unit: '人', icon: 'chart' },
    { label: '未配班主任', value: '2', unit: '个', icon: 'user' }
  ],
  grades: ['全部年级', '七年级', '八年级', '九年级'],
  classes: [
    { id: 'g701', name: '七年级 1 班', grade: '七年级', head: '王老师', students: 45, attendance: 98, avg: 86, status: { text: '正常', tone: 'ok' } },
    { id: 'g702', name: '七年级 2 班', grade: '七年级', head: '王老师', students: 45, attendance: 96, avg: 88, status: { text: '正常', tone: 'ok' } },
    { id: 'g703', name: '七年级 3 班', grade: '七年级', head: '李老师', students: 44, attendance: 92, avg: 81, status: { text: '考勤偏低', tone: 'warn' } },
    { id: 'g704', name: '七年级 4 班', grade: '七年级', head: '—', students: 45, attendance: 0, avg: 0, status: { text: '待配班主任', tone: 'bad' } },
    { id: 'g801', name: '八年级 1 班', grade: '八年级', head: '张老师', students: 46, attendance: 97, avg: 84, status: { text: '正常', tone: 'ok' } },
    { id: 'g802', name: '八年级 2 班', grade: '八年级', head: '陈老师', students: 45, attendance: 95, avg: 83, status: { text: '正常', tone: 'ok' } },
    { id: 'g803', name: '八年级 3 班', grade: '八年级', head: '赵老师', students: 44, attendance: 94, avg: 79, status: { text: '正常', tone: 'ok' } },
    { id: 'g901', name: '九年级 1 班', grade: '九年级', head: '孙老师', students: 43, attendance: 99, avg: 90, status: { text: '正常', tone: 'ok' } },
    { id: 'g902', name: '九年级 2 班', grade: '九年级', head: '—', students: 42, attendance: 0, avg: 0, status: { text: '待配班主任', tone: 'bad' } }
  ],
  teachers: ['王老师', '李老师', '张老师', '陈老师', '赵老师', '孙老师']
}
