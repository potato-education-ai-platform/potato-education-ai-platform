// 家长课堂 / 家庭教育专栏内容（数据与视图共用的单一内容源，纯本地静态内容，无外部依赖）。
export interface ParentEducationTag { text: string; tone: 'warn' | 'info' | 'outline' | 'ok' }

export interface ParentEducationArticle {
  id: string
  category: string
  tag: ParentEducationTag
  views: string
  title: string
  sub: string
  cover: string
  coverLabel: string
  content: string[]
  readMinutes: number
  author: string
  source: string
}

export const educationChips = [
  { key: 'all', label: '全部专栏' },
  { key: 'psychology', label: '青春期心理' },
  { key: 'habit', label: '学习习惯' },
  { key: 'communicate', label: '亲子沟通' },
  { key: 'plan', label: '升学规划' }
]

export const educationHero = {
  tag: '本期推荐 · 家长课堂',
  title: '家长课堂：如何培养孩子的自主学习力',
  sub: '本期精选 9 篇育儿专栏 · 覆盖青春期心理、学习习惯、亲子沟通与升学规划',
  actionLabel: '开始阅读本期推荐',
  articleId: 'a1',
  art: { subject: 'default' as const, label: '家长课堂 · 亲子学习场景' }
}

export const educationArticles: ParentEducationArticle[] = [
  {
    id: 'a1', category: 'habit', tag: { text: '热门', tone: 'warn' }, views: '3.2 万',
    title: '告别写作业拖延症的 3 个方法', sub: '启动难、易分心？三个今晚就能用上的小工具',
    cover: 'default', coverLabel: '文章封面 · 书桌与闹钟',
    readMinutes: 4, author: '王敏 · 家庭教育指导师', source: '马铃薯家长课堂',
    content: [
      '孩子写作业拖延，往往不是懒，而是任务看起来太大、不知道从哪里开始。把「写完数学作业」拆成「先做 5 道计算题」，启动的门槛就会低很多。',
      '可以准备一张便签，让孩子自己写下今晚的三件小任务，每完成一件就打勾。家长只负责在旁提醒时间，不催促、也不代劳。',
      '坚持一周后，和孩子一起回顾：哪一件最容易开始、哪一件最容易分心，再一起调整方法。'
    ]
  },
  {
    id: 'a2', category: 'psychology', tag: { text: '新课', tone: 'info' }, views: '1.5 万',
    title: '青春期孩子不愿沟通怎么办', sub: '先倾听后表达，三步打开孩子的话匣子',
    cover: 'art', coverLabel: '文章封面 · 沙发亲子对谈',
    readMinutes: 5, author: '李静 · 青少年心理老师', source: '马铃薯家长课堂',
    content: [
      '青春期孩子不愿开口，常常是因为担心一说话就被评价。家长可以先放下追问，选一个轻松的时机聊点无关成绩的小事。',
      '第一步是听完不打断；第二步是复述孩子的感受，比如「听起来你今天挺委屈的」；第三步才是表达自己的担心和建议。',
      '如果孩子暂时不想说，也可以约一个固定时间再聊，让他知道家长一直在，但不逼问。'
    ]
  },
  {
    id: 'a3', category: 'communicate', tag: { text: '育儿指南', tone: 'outline' }, views: '1.5 万',
    title: '高效亲子阅读书单推荐', sub: '分龄书单与每周共读计划，陪读不焦虑',
    cover: 'chinese', coverLabel: '文章封面 · 亲子共读',
    readMinutes: 4, author: '周婷 · 儿童阅读推广人', source: '马铃薯家长课堂',
    content: [
      '亲子阅读的关键不是读了多少本，而是孩子愿不愿意继续读。低年级可以从图文结合的故事书开始，高年级再逐步过渡到整本书阅读。',
      '建议每周固定三个共读时段，每次 20 分钟。读完后用一两个开放问题聊聊人物和情节，不把阅读变成阅读理解测试。',
      '把选书权适当交给孩子，家长提供两三个候选即可，兴趣是最好的阅读动力。'
    ]
  },
  {
    id: 'a4', category: 'psychology', tag: { text: '育儿指南', tone: 'outline' }, views: '1.2 万',
    title: '期中考试后的情绪疏导', sub: '先接住情绪，再和孩子一起复盘试卷',
    cover: 'history', coverLabel: '文章封面 · 灯下谈心',
    readMinutes: 4, author: '陈阳 · 学校心理辅导中心', source: '马铃薯家长课堂',
    content: [
      '考试结束后，孩子可能比家长更在意结果。先关注情绪，再谈分数：可以问「你自己对这次考试感觉怎么样？」',
      '等情绪平稳后，一起把失分题分成「粗心」「没掌握」「时间不够」三类，每类只选一道典型题复盘，避免面面俱到。',
      '最后和孩子约定一个下一步的小目标，比如每天多练 5 分钟口算，让复盘落到可执行的小行动上。'
    ]
  },
  {
    id: 'a5', category: 'habit', tag: { text: '育儿指南', tone: 'outline' }, views: '2.1 万',
    title: '番茄钟法：让孩子专注 25 分钟', sub: '把大任务拆成小番茄，专注力慢慢练出来',
    cover: 'science', coverLabel: '文章封面 · 番茄钟',
    readMinutes: 3, author: '刘畅 · 学习力教练', source: '马铃薯家长课堂',
    content: [
      '番茄钟法把学习分成「专注 25 分钟 + 休息 5 分钟」的小段。对小学生可以从 15 分钟起步，循序渐进地延长时间。',
      '开始前和孩子一起写清这一小段要完成的任务，学习期间把手机、玩具收远，休息时可以起身喝水、远眺。',
      '每完成四个番茄钟，可以安排一次 20 分钟左右的较长休息。记录每天的完成数量，比单纯催促更有成就感。'
    ]
  },
  {
    id: 'a6', category: 'plan', tag: { text: '新课', tone: 'info' }, views: '1.8 万',
    title: '初中三年时间规划表', sub: '从七年级开始排好节奏，升学不慌张',
    cover: 'geo', coverLabel: '文章封面 · 规划表',
    readMinutes: 6, author: '张宁 · 升学规划老师', source: '马铃薯家长课堂',
    content: [
      '七年级重在适应：熟悉各科学习节奏，养成预习、复习和整理错题的习惯，不必过早陷入刷题。',
      '八年级学科难度上升，可以逐步建立优势学科，同时关注薄弱学科的补漏；九年级则围绕复习节奏，安排阶段性的检测与查缺。',
      '规划表要留出运动和休息的时间，每学期和孩子一起复盘一次，根据实际情况调整，而不是一次排死。'
    ]
  },
  {
    id: 'a7', category: 'communicate', tag: { text: '热门', tone: 'warn' }, views: '2.6 万',
    title: '每天 15 分钟亲子对话', sub: '不追问成绩，先聊今天发生的事',
    cover: 'english', coverLabel: '文章封面 · 餐桌对话',
    readMinutes: 3, author: '林晓 · 亲子沟通讲师', source: '马铃薯家长课堂',
    content: [
      '每天留出 15 分钟，关掉电视和手机，和孩子聊聊今天发生的事。可以从「今天有什么开心的事」这样轻松的问题开始。',
      '对话时少用「你为什么」，多用「后来呢」「你当时怎么想」，让孩子愿意把话讲完整。',
      '如果孩子提到烦恼，先表示理解，再一起想办法。这 15 分钟不谈成绩，反而更容易听到孩子真正的想法。'
    ]
  },
  {
    id: 'a8', category: 'plan', tag: { text: '育儿指南', tone: 'outline' }, views: '1.1 万',
    title: '期末复习计划怎么排', sub: '三轮复习法，帮孩子把书读薄',
    cover: 'math', coverLabel: '文章封面 · 复习计划',
    readMinutes: 5, author: '赵蕾 · 班主任', source: '马铃薯家长课堂',
    content: [
      '第一轮回归课本，梳理每科的知识框架和基础概念；第二轮整理错题与易混点，集中攻克薄弱环节；第三轮做限时练习，熟悉考试节奏。',
      '复习计划按周制定，每天安排两到三科，文理交叉，避免长时间只学一科。每完成一项就勾掉，孩子会更有掌控感。',
      '保证睡眠和运动，考前一晚不熬夜刷题，把状态调整好比多做一套卷子更重要。'
    ]
  },
  {
    id: 'a11', category: 'communicate', tag: { text: '育儿指南', tone: 'outline' }, views: '0.9 万',
    title: '家庭会议怎么开', sub: '每周一次 20 分钟，让孩子学会表达与协商',
    cover: 'default', coverLabel: '文章封面 · 家庭会议',
    readMinutes: 4, author: '孙悦 · 家庭教育讲师', source: '马铃薯家长课堂',
    content: [
      '家庭会议可以固定在每周日的晚饭后，时长 20 分钟左右。每人都有发言机会，家长也要认真听孩子说。',
      '会议可以按「感谢—议题—约定」三步进行：先说说这周想感谢谁，再讨论一件家庭小事，最后形成一个大家都能做到的小约定。',
      '约定写下来贴在显眼处，下周会议先回顾执行情况。孩子参与制定规则，更愿意主动遵守。'
    ]
  }
]
