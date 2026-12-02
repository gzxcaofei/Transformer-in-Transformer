// Static word classes for the built-in analyzer.
//
// Everything here is data: domain concepts and compounds that must not be
// split, and closed word classes (function words, predicates, transparent
// heads) that tell the shallow parser what a word can be. With a running
// N-LTP / Stanza service the parser data comes from there and only the concept
// lists are used.

const words = source => source.trim().split(/\s+/)

// Concepts and compounds kept as one unit.
export const CONCEPTS = new Set([
  ...words(`
  彻底的怀疑论 怀疑论 怀疑主义 确定性 真理 科学 知识 意见 意识 自我意识 对象 主体 客体 实体 主体性 客观性
  经验 感性 感性确定性 知觉 知性 理性 精神 绝对精神 绝对知识 概念 理念 绝对理念 逻辑学 逻辑科学 辩证逻辑 形式逻辑
  本质 形式 内容 结构 系统 整体 形而上学 本体论 认识论 先验 先验逻辑 先验哲学 辩证法 精神现象学 现象学 现象 实存 存在 定在 变易 虚无
  自在 自为 自在自为 为他 否定 否定之否定 扬弃 中介 直接性 反思 规定 规定性 环节 总体 体系 体系哲学 方法 开端
  逻辑者 一元论 二元论 唯物主义 唯心主义 自然 自我认识 判断 推理 综合 分析 同一 同一性 差异 矛盾 根据 质料 数量 质量
  尺度 无限 有限 恶的无限 真无限 自由 必然性 可能性 现实性 现实 偶然性 历史 时间 空间 回忆 表象 直观 想象力
  伦理 道德 艺术 宗教 承认 欲望 生命 劳动 主奴 主奴关系 主奴辩证法 苦恼意识 斯多葛主义 哀怨意识 伦理实体 法权
  道德主体 伦理主体 自我 他者 他人 相互承认 斗争 死亡 恐惧 教化 知性规律 颠倒的世界 力的王国 意识经验
  判断力 自我规定 自我运动 自我展开 自由意志 决定论 目的论 因果性 意向性 主体间性 生活世界 此在 共在 异化 物化
  意识形态 生产力 生产关系 资本 资本主义 市民社会 国家 市场 市场经济 社会契约 正义 平等 权利 义务 责任 公正 功利主义
  价值 价值观 意义世界 语言游戏 私人语言 理性主义 经验主义 实在论 反实在论 唯名论 局域实在论 怀疑论者 二律背反
  人工智能 机器学习 深度学习 强化学习 神经网络 循环神经网络 卷积神经网络 大语言模型 语言模型 自然语言 自然语言处理
  注意力机制 自注意力 余弦相似度 向量空间 词向量 算法 数据 模型 训练数据 算力 隐私 透明度 可解释性
  区块链 互联网 信息 信息论 复杂系统 量子力学 量子纠缠 相对论 热力学 进化论 自然选择 基因 免疫系统 神经科学 认知科学
  心理学 社会学 经济学 政治学 人类学 语言学 法学 医学 数学 物理学 生物学 哲学 美学 教育 文化 传统 现代性 技术 工具理性
  思想 思维 思维方式 规律 语言 个体 全体 群体 人类 证据 观念 观念论 范畴 范畴论 命题 永久性 有限性 有限者 无限者 普遍性 特殊性 个别性 实体性 形态 意识形式 自然哲学 精神哲学 法哲学 思辨 思辨逻辑 思辨概念 历史性 语境 心灵 心智 身体 物质 运动 属性 表征 信念 信仰 情感 意志 行动 行为 实践 理论 解释学 诠释学 语义 符号 指称 社会 政治 法律 生产方式
  等价 等价物 一般等价物 交换价值 使用价值 剩余价值 商品 货币 社会存在 社会意识 社会关系 阶级 阶级意识 医疗诊断 社会信任 阶层流动 公共领域 公共理性 气候变化 可持续发展 全球化 通货膨胀 货币政策 财政政策
  `),
  ...words(`
  skepticism certainty consciousness self-consciousness experience sensibility perception understanding reason spirit
  concept idea logic dialectic metaphysics ontology epistemology subject object substance truth recognition desire life labour
  negation sublation mediation reflection immediacy determination moment totality system method beginning judgment inference
  identity difference contradiction ground freedom necessity possibility actuality history time recollection representation
  intuition morality religion justice ethics algorithm algorithms knowledge language thought reason art state law market society technology
  `),
  'absolute knowledge', 'ethical life', 'machine learning', 'deep learning', 'artificial intelligence', 'neural network',
  'neural networks', 'language model', 'language models', 'large language model', 'free will', 'natural selection',
  'quantum mechanics', 'social contract', 'attention mechanism',
  ...words(`
  Anerkennung Aufhebung Geist Bewusstsein Selbstbewusstsein Begriff Idee Logik Phänomenologie Erfahrung Gewissheit Zweifel
  Skepsis Methode System Systemphilosophie Natur Selbsterkenntnis Wissenschaft Philosophie Monismus Unendlichkeit Endlichkeit
  Vermittlung Entfremdung Sittlichkeit Moralität Kunst Religion Dialektik Metaphysik Ontologie Erkenntnistheorie Subjekt Objekt
  Substanz Wahrheit Freiheit Notwendigkeit Möglichkeit Wirklichkeit Geschichte Zeit Erinnerung Vorstellung Anschauung Verstand
  Vernunft Idealismus Phänomen Wesen Existenz Dasein Werden Quantität Qualität Widerspruch Identität Differenz Grund Bedingung
  Ursache Wirkung Inhalt Zweck Mittel Herrschaft Knechtschaft Arbeit Leben Begierde Stoizismus Skeptizismus
  `),
  'absolutes Wissen', 'das Logische', 'unglückliches Bewusstsein'
])

// Persons are agents by nature: they never count as a claimed or true topic.
export const PERSONS = new Set(words(`
  黑格尔 皮平 康德 泰勒 科耶夫 霍布斯 哈贝马斯 亨利希 罗尔斯 富尔达 特乌尼森 哈特曼 维特根斯坦 柏拉图 亚里士多德 苏格拉底
  笛卡尔 休谟 费希特 谢林 海德格尔 胡塞尔 尼采 叔本华 阿多诺 马克思 恩格斯 列宁 福柯 德里达 萨特 斯宾诺莎 莱布尼茨 洛克 卢梭
  孔子 孟子 荀子 老子 庄子 朱熹 王阳明 牛顿 爱因斯坦 达尔文 图灵 弗洛伊德 作者 学者 读者 人们 大家 研究者 哲学家 科学家
  Hegel Pippin Kant Taylor Kojeve Habermas Henrich Rawls Fulda Theunissen Hartmann Wittgenstein Plato Aristotle Descartes Hume
  Marx Heidegger Nietzsche Foucault Newton Einstein Darwin Turing author authors people someone
`))

// "X 的本质", "X 的意义": the head only points back to X.
export const TRANSPARENT = new Set(words(`
  本质 实质 意义 含义 意思 涵义 定义 作用 功能 功用 关系 联系 区别 差异 差别 不同 特征 特点 特性 性质 原因 缘由 理由 来源 起源
  优点 缺点 优势 劣势 利弊 弊端 坏处 成因 起因 动因 诱因 现状 趋势
  本源 根源 核心 关键 重点 重要性 必要性 地位 角色 机制 原理 方式 途径 过程 结果 后果 影响 前提 基础 背景 问题 答案 看法 观点
  立场 理解 情况 例子 实例 类型 种类 方面 部分 层面 阶段 界限 限度 边界 标准 内涵 外延 定位 价值 形成 发展 变化 产生 出现 消失 建立 生成 演变 转变 总和
  nature essence meaning definition role function relation relationship difference feature cause origin core basis
  background problem question example kind type aspect part limit scope sense extent way condition
  Wesen Bedeutung Sinn Rolle Funktion Verhältnis Unterschied Merkmal Grund Ursprung Kern Grundlage Frage Beispiel Teil Grenze Grenzen Sinne Weise
`))

export function isTransparent(term) {
  if (TRANSPARENT.has(term)) return true
  const low = term.toLowerCase()
  return TRANSPARENT.has(low) || TRANSPARENT.has(low.replace(/s$/, ''))
}

// Words that talk about the exchange itself, never concepts.
export const META = new Set(words(`
  请 请问 请用 帮我 帮忙 麻烦 回答 简介 简要 简述 概述 总结 归纳 说说 谈谈 讲讲 解释一下 说明 分析一下 详细 详细地 具体 一下 一段 一句话 一句 这句话 那句话
  原话 原文 全文 文章 文中 论文 文献 段落 句子 上文 下文 以上 以下 上述 前文 内容 文本 材料 资料 中文 英文 德文 翻译 通顺 流畅
  说法 看法 观点 解读 解说 叙述 论述 表述 陈述 阐述 考量 考虑 章节 本章 本文 本书 本人 笔者 东西 事情 样子 地方 时候 时刻 情形 场合 程度 角度 层次 整个 后面 前面 上面 下面 部分 第一 第二 第三 其一 其二 前者 后者 一点 这点 那点 帮助 好处 词 字 词语
  插件 工具 按钮 界面 页面 设置 下拉 弹窗 弹出 文件 文件夹 目录 路径 代码 仓库 脚本 命令 终端 报错 日志 配置 接口 令牌 账号 密码 版本 下载 上传
  安装 卸载 打包 压缩包 压缩 发布 部署 运行 重启 调试 测试 功能 模块 对话记录 记录 会话 聊天 提示词 token tokens pdf PDF md zip json JSON
  settings plugin plugins please answer explain summarize file files code repo button page bug error log
`))

// A clause that opens with one of these orders something about the answer.
export const INSTRUCTION = new Set(words(`
  回答 简介 简要 简述 概述 总结 归纳 说说 谈谈 讲讲 翻译 改写 续写 润色 修改 阐明 举例 列出 查阅 阅读 参考 引用原文 补充
`))

// Modifiers: they qualify a concept and own nothing.
export const ADJECTIVE = new Set(words(`
  彻底 真实 虚假 绝对 相对 静态 动态 描述性 一般性 先天 后天 直接 间接 外部 内部 初步 明确 具体 抽象 客观 主观 现代 传统 普遍 特殊 个别 单独 独立 完整 完善 准确 精确 复杂 简单 重要 根本 基本 主要 次要 明显 纯粹 单纯 内在 外在 最终 终极 整体性 总体性 唯一 共同 新 旧 大 小 高 低 好 坏
`))

// A predicate word standing in a noun slot, not a concept of its own.
export const isVerbal = term => !CONCEPTS.has(term) && (VERBS.has(term) || /..(出来|起来|下去|下来|出去|上来|过来|进来)$/.test(term))

// Verbs that only carry an object (具有意义, 获得满足): never part of a compound.
export const LIGHT = new Set(words(`
  具有 拥有 具备 满足 展开 获得 得到 提供 产生 造成 导致 成为 变成 看作 视作 视为 缺乏 缺少 需要 依赖 引起 引发 达到 保持 实现 提出 避免 陷入 面对 使用 利用 采取 采用 运用 给予 赋予 属于 包含 包括 来自 来自于 在于 处于 指向 进行 拟定 指明 引用 输出 说明 证明 辨识 发现 寻求 支持 出于 基于
`))

export const PRONOUNS = new Set(words(`
  我 你 他 她 它 我们 你们 他们 她们 它们 自己 自身 本身 其 其他 其它 此 这 那 这个 那个 这些 那些 这里 那里 这样 那样 这种 那种 彼此 对方 谁 什么 哪些 哪个 哪 哪里 哪儿 何处 何时 何人 何种 多少 什么样 怎样的 何 某 某个 某些 某种
  i you he she it we they me him her us them this that these those who whom which what itself themselves one ones
  ich du er sie es wir ihr mich dich ihn uns sich dieser diese dieses jener jene jenes wer was welcher welche welches welchem welchen man
`))

export const INTERROGATIVE = words(`
  为什么 为何 何以 何故 如何 怎样 怎么样 怎么 是否 能否 可否 是不是 能不能 会不会 有没有 什么 哪些 哪个 哪里 哪儿 何处 何时 还是 谁 多少 几个 几种 吗 呢
`)

const ZH_FUNCTION = words(`
  为什么 为何 何以 何故 如何 怎样 怎么样 怎么 是否 能否 可否 是不是 能不能 会不会 有没有
  的 地 得 了 着 过 吗 呢 吧 啊 呀 嘛 么 所 们 等 等等 之 来 去 上 下 中 里 内 外 时 后 前 间 之间 之中 之内 之外 之后 之前 以内 以外 方面
  和 与 及 以及 或 或者 还是 而 而且 并 并且 但 但是 然而 不过 因为 由于 所以 因此 因而 于是 从而 进而 乃至 甚至 如果 假如 倘若 只要 只有 即使 虽然 尽管 既然 无论 不管 否则 除非 那么 则 即 便 就 才 又 再 还 也 都 均 皆 只 仅 仅仅
  已 已经 曾 曾经 正 正在 仍 仍然 将 将要 会 要 能 能够 可以 可 可能 应 应该 应当 必须 须 必然 不 没 没有 未 非 无 不能 不会 不是 不再 并非 不得不 未必
  很 更 最 太 十分 非常 极 极其 特别 尤其 真 真正 真的 本来 原本 本质上 实际上 事实上 其实 直接 间接 逐渐 逐步 不断 首先 其次 最后 然后 同样 同时 相互 互相 始终 一直 总 总是 永远 常 常常 往往 通常 一般 几乎 大约 究竟 到底 毕竟 恰恰 毋宁 反而 反过来 仿佛 似乎
  以此 因此 借此 据此 才有 也就 一致 相关 切实 预先 事先 事后 只能 并不 完全 如此 单纯 诚然 的确 确实 显然 当然 必定 一定 大概 或许 也许 恐怕 尚且 尚 暂且 暂时 随即 随后 此后 此时 当时 立即 重新 再次 反复 依次 逐一 分别 各自 共同 一起 单独 独自 亲自 自行 自动 无疑 无非 唯有 唯独 尤为 颇为 较为 更为 极为 过于 足以 得以 难以 易于 便于 至于 由此 故而 以便 以免 以致 不论 不仅 不但 何况 况且 此外 再者 总之 换言之 也就是说 亦即 亦 乃 乃是 方才 刚刚 向来 历来 从来 一向 最初 最终 终于 终究 目前 现在 如今 今天 过去 将来 以往 从前 起来 下去 出来 上来 下来 进来 出去 过来 而言 来看 来讲 之所以 好像 比较 相当 稍微 明确 清楚 必要 充分 唯一 主要 大致 大体 基本上 尽管如此 与此同时 另一 本 该 各 诸 每一 诸多 若干 整 半 全 凡 凡是 若 如若 倘 设若 纵使 哪怕 以来 以后 以上 以下 左右 上述 下述 某一 同一个 几种 这几种 哪几种 几个 怎么办
  起 起到 起着
  一 二 三 两 几 多 少 些 一些 一个 一种 一方面 另一方面 一切 所有 全部 任何 每 每个 各 各种 各个 许多 很多 不同 另 另外 其中 个 种 类 次 项 条 件 位 名 场 段 句 话 点 步 层 章 节 年 月 日
  对于 关于 在 从 由 被 把 对 以 用 按 按照 根据 依据 依照 基于 通过 经过 经由 凭借 借助 为 为了 给 向 朝 往 到 至 跟 同 比 比如 例如 作为 当作 除了 随着 沿着 就是 便是 是 有 没有 像 如 如同 一样 一般来说
  其所 来说 说来 将会 换句话说 或者说 看起来 又要 才能 再到 不仅仅 而又 既 既不 从中 最好 反正 至少 至多 无可 看看 这么 那么 多么 及其 以及其 如此这般 是否 是在 就在 也在 有权 无权 二者 两者 三者 最为 自家
  试图 想 想要 希望 觉得 认为 知道 看 看到 看来 说 说明 指出 所谓 称为 叫做 叫 进行 开始 继续 使 使得 让 令 据此 如此
`)

const EN_FUNCTION = words(`
  the a an and or but if then else than as of to in on at by for with from into onto over under between among through during before after about against without within
  is are was were be been being am do does did done doing have has had having can could may might must shall should will would not no nor never ever also only just even still yet
  how why when where whether there here very more most less least much many some any each every all both either neither other another such same so too again once its their our your his her my
  really actually itself e.g i.e etc
  try tries tried trying seek seeks sought attempt attempts attempted aim aims aimed want wants wanted seem seems seemed tend tends tended begin begins began
  because since although though while whereas unless until therefore thus hence however moreover about
`)

const DE_FUNCTION = words(`
  der die das den dem des ein eine einen einem einer eines und oder aber wenn dann als wie von vom zu zum zur in im an am auf aus bei beim für mit nach über um unter vor durch gegen ohne zwischen
  ist sind war waren sein bin bist wird werden wurde wurden hat haben hatte hatten kann können könnte muss müssen soll sollen sollte darf will wollen nicht kein keine keinen auch nur noch schon sehr mehr so doch
  dass ob weil da damit sowie sondern denn nun hier dort immer wieder wohl etwa dies sich ihm ihr ihre ihren ihrem seiner seine seinen seinem deren dessen warum wann wo wodurch womit inwiefern weshalb wieso wozu woher wohin worin woraus worauf worüber versucht versuchen möchte möchten scheint scheinen wollen
`)

export const FUNCTION = new Set([...ZH_FUNCTION, ...EN_FUNCTION, ...DE_FUNCTION])

// Predicates. Words that can also be nouns are resolved by position.
export const VERBS = new Set(words(`
  规范 规定 决定 影响 改变 构成 产生 导致 促进 推动 限制 约束 塑造 解释 证明 定义 理解 认识 把握 支配 控制 统治 主宰 指导 引导 主导 要求 需要 依赖 取决 取决于
  来自 来源于 源于 源自 出自 属于 包含 包括 蕴含 蕴涵 体现 反映 表现 表达 表示 意味 意味着 等于 成为 变成 变为 转化 转化为 转变 转变为 发展 发展为 发展到 形成 建立 建构 构造 构建 创造 生产
  消解 取消 否定 肯定 扬弃 超越 克服 反对 批判 批评 继承 重建 重构 推翻 取代 替代 代替 实现 完成 保证 保障 确保 维持 维护 破坏 瓦解 颠覆 遮蔽 揭示 显示 呈现 显现 规训 驯化 异化 物化 摧毁 削弱 增强 加强 加剧 引发 引起 造成 诱发
  中介 连接 区分 区别 分离 统一 综合 分析 推出 推导 得出 引出 预设 假定 假设 设定 支持 支撑 奠定 限定 界定 描述 刻画 测量 计算 预测 模拟 生成 学习 训练 优化 调整 适应 处理 解决 回应 讨论 研究 考察 审视 关注 围绕 涉及 指向 面向 通向 走向 回到 返回 进入 离开 达到 抵达
  结束 发生 出现 消失 变化 运动 作用 作用于 服务 服务于 服从 遵循 违背 符合 适用 适用于 应用 使用 利用 运用 采用 采取 选择 决策 判断 评价 评估 衡量 赋予 给予 提供 剥夺 占有 拥有 具有 具备 缺乏 缺少 享有 承担 负责 承认 尊重 信任 怀疑 质疑 相信 主张 宣称 声称 强调 忽视 忽略 遗忘 回忆 想象 思考 反思 感知 体验 经历 看待 对待 存在 成立 起源 起源于 组成 组织 统摄 规约 监督 监管 治理 管理 干预 激励 惩罚 保护 伤害 威胁 排斥 吸引 融合 渗透 扩展 延伸 传播 复制 编码 解码 映射 投射 还原 归结 归结为 归于 追问 回答 满足 展开 上升 上升到 过渡 过渡到 颠倒 分化 差异化 获得 得到 接受 保持 缺乏 提出 引入 引出 拒绝 推动 进行 预设 拟定 拟 抵御 尝试 发现 说明 表明 证实 论证 概括 归纳 演绎 诉诸 规划 看出 得知 借用 承接 面对 出于 归因 归因于 依托 依靠 建立起 引导 迫使 促使 使得 导向 指称 指涉 对应 对应于 符合于 相容 误以为 以为 在于 处于 位于 源起 生成于 内在于 外在于 对比 比较 重塑 书写 定位 驱动 调节 平衡 打破 突破 化解 调和 区隔 限定于 先于 高于 优于 低于 大于 小于 看作 视作 视为 当成 说成 发展成为 拟定 指明 反驳 陷入 避免 看懂 寻求 确认 辨识 断言 暗示 应对 分为 辩护 来自于 取自 输出 输入 引用 看成 归为 划分 划分为 提纯 观察 跳跃 浓缩 分裂 修改 转向 转入 迈向 趋向 趋向于 倾向于 采集 收集 抵抗 放弃 追求 回避
`))

const EN_VERB_BASE = words(`
  regulate determine influence affect change constitute produce cause promote drive limit constrain shape explain prove define understand know grasp dominate control govern guide lead require need depend come derive belong contain include imply reflect express mean equal become turn transform develop form establish build construct create generate dissolve cancel negate affirm overcome transcend oppose criticize inherit rebuild replace realize complete guarantee ensure maintain preserve destroy undermine subvert conceal reveal show present mediate connect distinguish separate unify synthesize analyze infer presuppose assume suppose support ground found delimit describe characterize measure compute predict simulate learn train optimize adjust adapt process solve address discuss study examine consider concern involve point return enter leave exist occur appear vanish move act serve obey follow violate fit apply use utilize adopt choose decide judge evaluate assess make take keep call become arise emerge relate refer differ matter work live speak tell ask play foster enhance reinforce strengthen weaken hinder help hold lie rest stand fall rise grow decline write read teach educate inform communicate interact compete exploit oppress liberate justify legitimize give provide deprive possess own have bear recognize respect trust doubt question believe claim assert emphasize ignore forget remember imagine think reflect perceive experience treat organize structure manage protect harm threaten exclude attract merge extend spread encode decode map project reduce satisfy unfold invert differentiate reshape model enable prevent allow
`)
export const EN_VERBS = new Set()
for (const base of EN_VERB_BASE) {
  EN_VERBS.add(base)
  if (/e$/.test(base)) {
    EN_VERBS.add(`${base}s`); EN_VERBS.add(`${base}d`)
  } else if (/[^aeiou]y$/.test(base)) {
    EN_VERBS.add(`${base.slice(0, -1)}ies`); EN_VERBS.add(`${base.slice(0, -1)}ied`)
  } else if (/(s|x|z|ch|sh|o)$/.test(base)) {
    EN_VERBS.add(`${base}es`); EN_VERBS.add(`${base}ed`)
  } else {
    EN_VERBS.add(`${base}s`); EN_VERBS.add(`${base}ed`)
  }
}

export const DE_VERBS = new Set(words(`
  bestimmt bestimmen beeinflusst beeinflussen verändert verändern bildet bilden erzeugt erzeugen verursacht fördert begrenzt prägt erklärt erklären beweist definiert versteht verstehen erkennt erkennen begreift beherrscht kontrolliert regelt regeln leitet verlangt fordert braucht hängt stammt gehört enthält umfasst impliziert spiegelt drückt bedeutet heißt gleicht wird verwandelt entwickelt entwickeln formt begründet begründen baut schafft schaffen löst hebt negiert bejaht überwindet kritisiert ersetzt verwirklicht vollendet garantiert sichert erhält zerstört verbirgt zeigt zeigen offenbart vermittelt vermitteln verbindet unterscheidet trennt vereint setzt setzen stützt beschreibt misst berechnet lernt löst betrachtet betrifft führt existiert entsteht erscheint verschwindet bewegt wirkt dient folgt passt verwendet benutzt wählt urteilt beurteilt gibt besitzt hat trägt anerkennt achtet bezweifelt glaubt behauptet betont vergisst erinnert denkt reflektiert wahrnimmt erfährt organisiert ordnet schützt bedroht erweitert macht machen bringt
`))

// "A 认为 / 指出 / 如何理解 …": A is a source, the topic is what follows.
export const ATTRIBUTION = new Set(words(`
  认为 指出 说 说过 提出 主张 宣称 声称 强调 理解 解读 探讨 叙述 引用 提到 谈到 讨论 写道 看待 阐述 论述 解释 批判 批评 拒绝 回应 考察 分析 研究 指责 断言 相信 以为 觉得
  think thinks say says claim claims argue argues hold holds
`))

// "X 具有 / 包含 / 需要 Y": the subject bears what the object names. Every other
// predicate carries its subject over to its object.
export const BEARING = new Set(words(`
  有 具有 拥有 具备 含有 带有 包含 包括 需要 缺乏 缺少 承担 享有 占有 经历 接受 获得 得到 保持
  have has had possess possesses contain contains include includes need needs lack lacks own owns bear bears require requires
  hat haben besitzt besitzen enthält enthalten umfasst umfassen braucht brauchen trägt tragen erfordert erfordern
`))

// Single-character suffixes that extend the word before them.
export const SUFFIX = new Set([...'性论学化者观力法体权链率度型式派界物场量值感域网器术制症病律族罪业品群税员家'])

// Tokens that mark an operational request instead of a conceptual one.
export const OPERATION = new Set(words(`
  插件 文件 文件夹 目录 路径 代码 仓库 脚本 命令 终端 报错 日志 配置 接口 令牌 账号 密码 版本 下载 上传 安装 卸载 打包 压缩 压缩包 发布 部署 运行 重启 调试 按钮 界面 页面 设置 下拉 弹窗 截图 链接 网址 邮箱 邮件 表格 文档 桌面 浏览器 服务器 数据库 端口 进程 依赖 编译 构建 提交 推送 合并 分支 拉取 回滚 备份 导出 导入 保存 删除 新建 创建 打开 关闭 复制 粘贴 修复 排查 升级 更新 初始化 复选框 输入框 记录 发给我 发送
  settings plugin plugins json api ui npm pnpm git github commit push pull install uninstall run build deploy fix debug file files folder path script command terminal error log config token button page server port zip upload download delete rename refactor typescript javascript python docker
`))
