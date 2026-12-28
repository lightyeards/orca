import type { HelpChapter } from './task-console-help-types'

export const HELP_CHAPTERS_ZH: HelpChapter[] = [
  {
    id: 'getting-started',
    number: '01',
    group: '基础入门',
    kicker: '第 1 / 6 页 · 核心概念',
    title: '快速上手与核心流程',
    summary:
      '任务总控台以「任务集合」为单位管理同一需求下的多智能体协作：每个改代码子任务独享隔离 Git Worktree，互不干扰，完成后一键合并回基准分支。',
    keywords: ['新手', '入门', '集合', 'worktree', 'git', '初始化', '合并', '流程', '页签'],
    sections: [
      {
        kind: 'steps',
        title: '从零完成一次协作开发的 4 个步骤',
        items: [
          {
            step: 'STEP 1',
            title: '新建任务集合',
            description: '点左侧「+」选定项目与主控预设，命名本次迭代或需求集合。',
            tone: 'note'
          },
          {
            step: 'STEP 2',
            title: '准备 Git / Worktree',
            description:
              '普通目录可直接点「AI 初始化」生成 .gitignore 并初始化，过程非模态不锁界面。',
            tone: 'default'
          },
          {
            step: 'STEP 3',
            title: '主控派发或 @plan',
            description: '在主控输入框发指令并行派发多个子任务，或用 @plan 生成带依赖的任务清单。',
            tone: 'default'
          },
          {
            step: 'STEP 4',
            title: '验收并合并分支',
            description: '在「确认清单」核对结论，点左侧「合并本组 Worktree」统一整合改动。',
            tone: 'success'
          }
        ]
      },
      {
        kind: 'cards',
        title: '顶部四大固定页签分工',
        columns: 2,
        items: [
          {
            tag: '聊方案',
            tagTone: 'default',
            title: '聊天讨论',
            description:
              '轻量讨论区，不创建 Worktree，适合先聊需求、看结构、拆方案，满意后一键转入主控面板执行。'
          },
          {
            tag: '主控核心',
            tagTone: 'note',
            title: '总控面板',
            description:
              '左侧管理子任务卡片、编排清单、共享契约与 Worktree 合并；右侧集中与主控对话、接收底部确认卡。'
          },
          {
            tag: '全局态势',
            tagTone: 'default',
            title: '全局看板',
            description:
              '按集合聚合多个子任务的实时进度与状态，快速识别卡顿、待确认或已完成的任务。'
          },
          {
            tag: '结论沉淀',
            tagTone: 'success',
            title: '确认清单',
            description:
              '自动汇总本次集合中你拍板的业务规则、接口契约与交互决定，支持筛选、定位原对话与导出 .md。'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'note',
        title: '未初始化 Git 也能先建集合',
        body: '即使项目目录还不是 Git 仓库，也可以直接创建集合并进行只读问答/代码分析；「AI 智能初始化」在后台工作区非模态运行，随时可切走处理别的集合，取消时还支持一键安全回滚新增的 .git 与 .gitignore。'
      }
    ]
  },
  {
    id: 'commands',
    number: '02',
    group: '基础入门',
    kicker: '第 2 / 6 页 · 指令速查',
    navTitle: '主控指令与 @ 路由',
    title: '主控指令与 @ 路由速查',
    summary:
      '在主控输入框里，直接输入文字会与主控模型对话；句首加上 @命令 即可派发独立 Worktree 子任务、追问已有任务、触发智能路由或批量编排。',
    keywords: ['@plan', '@编排', '@suggest', '@auto', '命令', '路由', '只读', '复核', '追问'],
    sections: [
      {
        kind: 'table',
        title: '常用 @ 指令一览',
        headers: ['输入格式', '触发行为', '适用场景与说明'],
        rows: [
          {
            command: '直接输入文字',
            commandTone: 'default',
            behavior: '主控聊天',
            detail: '不新建子任务、不建 Worktree，直接与当前集合主控讨论需求或整理思路。'
          },
          {
            command: '@预设名 任务内容',
            commandTone: 'note',
            behavior: '新建子任务',
            detail:
              '自动分配独立 Git Worktree 与编号（如 @claudeds0001）并行改代码；纯排查/只读意图自动免建 Worktree。'
          },
          {
            command: '@任务编号 补充要求',
            commandTone: 'note',
            behavior: '继续追问',
            detail:
              '向已有子任务（如 @dsh-oc-0001）追加指令或图片；任务异常时会保留 Worktree 进度原地恢复。'
          },
          {
            command: '@plan / @编排',
            commandTone: 'success',
            behavior: '多任务编排',
            detail:
              '拆分为带前后置依赖的 DAG 任务清单，确认后批量派发，支持独立 Verifier 自动验收与打回修复。'
          },
          {
            command: '@suggest / @auto',
            commandTone: 'default',
            behavior: '推荐 / 自动派发',
            detail:
              '@suggest 先出推荐卡片等你拍板；@auto 默认按本地规则 0 Token 瞬间选出最优预设并派发。'
          }
        ]
      },
      {
        kind: 'examples',
        title: '一键试用常用指令示例',
        items: [
          {
            title: '跨任务只读复核（自动读取 Git Diff 快照）',
            prompt: '@codex 复核 @dsh-oc-0001 的代码改动，检查边界条件与路径安全',
            description:
              '句中引用已有编号且含「复核 / 检查 / 审查」等只读意图时，系统自动附上目标任务的 Diff 快照并以只读模式评审。'
          },
          {
            title: '触发多阶段 DAG 任务编排',
            prompt: '@plan 拆分前后端接口联调与单元测试任务，先完成接口契约再并行实现页面与验证',
            description:
              '生成可视化依赖编排清单，你可以在弹窗中调整每个步骤的负责智能体、前置依赖与验收模式后再启动。'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'success',
        title: '自动识别只读排查，无需手动切换模式',
        body: '当派发指令包含「排查报错 / 只读分析 / 先给方案确认后再改」等只读语义时，系统自动跳过创建 Worktree 直接只读扫描当前目录；纯查代码也可以切到顶部「聊天讨论」页签。'
      }
    ]
  },
  {
    id: 'plan-verifier',
    number: '03',
    group: '编排与大额度协作',
    kicker: '第 3 / 6 页 · 多任务编排',
    title: '@plan 编排与独立验收',
    summary:
      '任务总控台内置独立的 DAG 编排引擎（非侵入式自研，不影响 Orca 原生编排），按依赖顺序批量推进子任务，并支持配置独立 Verifier 模型自动复核与打回修复。',
    keywords: ['plan', 'dag', '依赖', 'verifier', '验收', '自动打回', '修复', '600s', '超时'],
    sections: [
      {
        kind: 'steps',
        title: '独立 Verifier 自动验收闭环',
        items: [
          {
            step: 'STEP 1',
            title: '生成 DAG 清单',
            description: '用 @plan 生成带依赖关系的任务树，确认每个节点的执行预设与验收模式。',
            tone: 'note'
          },
          {
            step: 'STEP 2',
            title: '自动按依赖派发',
            description: '无前置阻塞的任务并行启动，每个改代码任务独享干净 Worktree。',
            tone: 'default'
          },
          {
            step: 'STEP 3',
            title: '独立 Verifier 复核',
            description: '上游完成后由独立验证预设审查改动与结果，避免执行者自审盲区。',
            tone: 'default'
          },
          {
            step: 'STEP 4',
            title: '放行或打回升级',
            description:
              '验收通过自动推进下游；不通过则带具体意见打回修复，超轮次或遇业务分歧时升级给你拍板。',
            tone: 'success'
          }
        ]
      },
      {
        kind: 'cards',
        title: '两种验收模式对比',
        columns: 2,
        items: [
          {
            tag: '推荐 · 配合大额度模型',
            tagTone: 'success',
            title: '独立 Verifier 自动验收',
            description:
              '适合使用 OpenCode Go 等大额度模型担任 Verifier。系统自动做多轮代码复核与打回修复，只在遇到业务决策或达到轮次上限时打扰你。'
          },
          {
            tag: '精细人工把关',
            tagTone: 'default',
            title: '手动逐个验收',
            description:
              '每个上游节点完成后停在「待验收」，由你预览 Diff 或测试结果后手动点「通过」再放行下游，适合高风险核心改动。'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'note',
        title: '辅助模型调用超时已提升至 600 秒',
        body: '拆解 @plan 清单、独立 Verifier 复核、确认结论提炼和全局看板总结等一次性辅助调用，默认等待上限为 600 秒，避免复杂仓库推理较慢时被误判超时。'
      }
    ]
  },
  {
    id: 'cc-switch-quota',
    number: '04',
    group: '编排与大额度协作',
    kicker: '第 4 / 6 页 · 额度与策略',
    title: 'CC Switch 大额度配置',
    summary:
      '如果你通过 CC Switch 管理了多个套餐（如 Codex、反重力、OpenCode Go），可在「打开设置 → 协作与额度」里按端点一键开启大额度充分协作，让高额度通道自动承担多轮验收与提炼。',
    keywords: [
      'cc switch',
      'opencode',
      'deepseek',
      'muse',
      '大额度',
      '轮次',
      '设置',
      '端点',
      '安全'
    ],
    sections: [
      {
        kind: 'steps',
        title: '3 步完成大额度协作配置',
        items: [
          {
            step: 'STEP 1',
            title: '打开总控设置',
            description: '点左侧智能体栏的「打开设置」，进入「协作、大额度与卡顿保护」区域。',
            tone: 'note'
          },
          {
            step: 'STEP 2',
            title: '勾选大额度端点',
            description:
              '直接勾选自动识别到的端点（如 opencode.ai），一次生效覆盖名下所有渠道预设。',
            tone: 'success'
          },
          {
            step: 'STEP 3',
            title: '指定默认验收/提炼器',
            description:
              '为独立 Verifier、确认清单提炼器挑选大额度预设，并按需调节高/标准额度最大轮次。',
            tone: 'default'
          }
        ]
      },
      {
        kind: 'table',
        title: '端点聚合与协作策略说明',
        headers: ['配置项', '作用范围', '推荐用法'],
        rows: [
          {
            command: '大额度端点开关',
            commandTone: 'success',
            behavior: '按真实端点聚合',
            detail:
              '开启 opencode.ai 即可同时覆盖 Claude / dsh / OpenCode 等挂在该端点下的 deepseek-v4.1-flash、muse-ember-1.1 预设。'
          },
          {
            command: '预设额度覆盖',
            commandTone: 'default',
            behavior: '单预设微调',
            detail:
              '默认「继承端点」，也可以单独将某个自定义智能体强制设为「高额度」或「标准额度」。'
          },
          {
            command: '协作轮次上限',
            commandTone: 'note',
            behavior: '防死循环保护',
            detail:
              '高额度默认允许更多轮 Verifier 复核与异步信箱往返，标准额度自动收紧轮次以节省配额。'
          },
          {
            command: '静默卡顿阈值',
            commandTone: 'warning',
            behavior: '60 – 1800 秒',
            detail: '默认 180 秒无输出触发底部卡顿提醒；若经常跑超长构建或测试可适当调高。'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'success',
        title: '严格只读扫描，绝不触碰密钥',
        body: '总控台仅以只读方式读取 ~/.cc-switch/cc-switch.db 中的提供商名称、应用类型与端点域名用于分组展示，绝不写入数据库，也绝不读取、透传或记录任何 API Key / Token。'
      }
    ]
  },
  {
    id: 'confirm-and-stall',
    number: '05',
    group: '确认沉淀与防卡顿',
    kicker: '第 5 / 6 页 · 人工把关与沉淀',
    navTitle: '底部确认卡与确认清单',
    title: '底部确认卡、确认清单与静默卡顿保护',
    summary:
      '所有需要你拍板的业务问题、权限审批、任务异常和静默卡顿，都会统一从主控输入框正上方非模态弹出——既不锁死界面，也不让你漏掉任何关键决定。',
    keywords: [
      '确认卡',
      '弹窗',
      'esc',
      '确认清单',
      '导出',
      'markdown',
      '卡顿',
      '停止',
      'watchdog',
      '详聊'
    ],
    sections: [
      {
        kind: 'steps',
        title: '一次业务确认的完整闭环',
        items: [
          {
            step: 'STEP 1',
            title: '底部确认卡弹出',
            description: '提问 / 审批 / 异常 / 卡顿统一浮现于主控输入框正上方。',
            tone: 'warning'
          },
          {
            step: 'STEP 2',
            title: '快捷拍板或详聊',
            description: '直接点编号选项、输入回复，或点「去聊天窗详聊 ↗」。',
            tone: 'default'
          },
          {
            step: 'STEP 3',
            title: '自动写入确认清单',
            description: '按集合归档至总控 SQLite，不污染项目 Git 工作区。',
            tone: 'success'
          },
          {
            step: 'STEP 4',
            title: '注入下游与导出',
            description: '新派发任务自动遵循结论，随时一键导出 Markdown。',
            tone: 'note'
          }
        ]
      },
      {
        kind: 'cards',
        title: '三类高频场景与快捷处理',
        columns: 3,
        items: [
          {
            tag: '业务确认 / 权限审批',
            tagTone: 'warning',
            title: '编号快选 · Esc 收起',
            description:
              '按 Esc 可折叠为单行轻提示；切到「全局看板」或其他子任务页签时，底部也会出现紧凑跟随条提醒。',
            shortcut: 'Esc'
          },
          {
            tag: '任务异常解释',
            tagTone: 'destructive',
            title: '保留 Worktree 原地恢复',
            description:
              '展示失败原因摘要，支持一键「恢复执行」或输入补充指示继续跑完，不必推倒重来。'
          },
          {
            tag: '静默卡顿 Watchdog',
            tagTone: 'note',
            title: '默认 180 秒无输出预警',
            description:
              '命令挂起时可「中断当前执行」「继续等待 +5 分钟」或输入新指示改道；运行中任务卡片与主控思考条也支持一键「停止」。'
          }
        ]
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: '确认清单整理与导出技巧',
        body: '切到顶部「确认清单 (N)」页签，可按「业务规则 / 交互体验 / 接口契约 / 架构约束 / 风险兜底」筛选、点击跳回原对话、手动增改或触发 AI「重新提炼」；项目收尾时直接点「复制 Markdown」或「导出 .md」即可沉淀为完整需求纪要。'
      }
    ]
  },
  {
    id: 'mailbox-and-faq',
    number: '06',
    group: '确认沉淀与防卡顿',
    kicker: '第 6 / 6 页 · 进阶协作与排障',
    navTitle: '异步信箱、契约与排障',
    title: '异步信箱、共享契约与常见问题',
    summary:
      '多个并行子任务可通过「共享契约与异步信箱」互通接口格式与约束，无需手工来回复制；下面同时整理了高频排障问答。',
    keywords: ['信箱', 'mailbox', '共享契约', '抽屉', 'faq', '常见问题', '排障', '切换模型'],
    sections: [
      {
        kind: 'cards',
        title: '共享契约与异步信箱如何协同',
        columns: 2,
        items: [
          {
            tag: '右侧覆盖抽屉',
            tagTone: 'note',
            title: '共享契约板（不挤压主控区）',
            description:
              '点左侧子任务栏的「共享契约」即可在右侧滑出覆盖抽屉，查看本组沉淀的 API 字段、约束条件与状态；所有新派发任务会自动注入有效契约。'
          },
          {
            tag: '结构化跨智能体通信',
            tagTone: 'success',
            title: '异步信箱（ask / reply / escalate）',
            description:
              '子任务输出结构化 orca-mailbox 块即可向其他子任务提问或同步接口变更；遇到无法自行拍板的业务问题会自动升级到底部确认卡。'
          }
        ]
      },
      {
        kind: 'faq',
        title: '常见问题速答',
        items: [
          {
            question: '子任务卡住了（一直在执行但没输出）怎么办？',
            answer:
              '超过静默阈值（默认 180 秒）后，任务卡片会亮起「疑似卡顿」徽标并弹出底部提醒；你也可以随时直接点任务卡片右上角或主控思考条里的「停止」按钮立刻中止当前轮次。'
          },
          {
            question: '「确认清单」和「共享契约」会在我的代码仓库里生成多余文件吗？',
            answer:
              '不会。它们都保存在任务总控台独立的本地 SQLite 数据库中，绝不污染项目目录的 Git 状态；只有当你主动点「导出 .md」时才会输出文件。'
          },
          {
            question: '子任务执行到一半想换模型怎么办？',
            answer:
              '点开顶部对应的子任务页签，在顶部模型切换栏选择目标智能体与模型即可无缝切换，保留当前 Worktree 改动继续推进。'
          },
          {
            question: '为什么 @plan 里的某个下游任务还没开始执行？',
            answer:
              '请点左侧「编排清单」查看该节点的前置依赖状态：上游任务尚未完成、独立 Verifier 正在打回修复、或等待你手动验收放行时，下游会自动排队等待。'
          }
        ]
      }
    ]
  }
]
