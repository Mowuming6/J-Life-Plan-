import React, { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import chatUploadIcon from './assets/icon/general/bubble-chat-upload-stroke-rounded.svg';
import petCatIcon from './assets/icon/epet/cat-stroke-rounded.svg';
import petLookTopIcon from './assets/icon/epet/look-top-stroke-rounded.svg';
import petViewIcon from './assets/icon/epet/view-stroke-rounded.svg';
import petHappyIcon from './assets/icon/epet/happy-01-stroke-rounded.svg';
import petSleepingIcon from './assets/icon/epet/sleeping-stroke-rounded.svg';
import petInLoveIcon from './assets/icon/epet/in-love-stroke-rounded.svg';
import petStarFaceIcon from './assets/icon/epet/star-face-stroke-rounded.svg';
import petWinkingIcon from './assets/icon/epet/winking-stroke-rounded.svg';
import { decodeGifFrames, isGifDataUrl, type DecodedGifFrame } from './utils/gifDecoder';
import * as petStorage from './utils/petStorage';
import './styles/DesktopPet.css';

// 内置默认宠物 GIF（按状态名对应）。浮窗是独立窗口，其 localStorage 与主窗口隔离，
// 因此浮窗读取不到主窗口写入的 custom_pet_* 时，直接回退到这里的打包内置 GIF，
// 保证“回复默认形象”后浮窗也显示默认黑猫形象，而不是兜底 icon。
import gifIdle from './assets/pet-gifs/待机.gif';
import gifCurious from './assets/pet-gifs/好奇.gif';
import gifHappy from './assets/pet-gifs/开心.gif';
import gifBored from './assets/pet-gifs/喝咖啡.gif';
import gifInteractive from './assets/pet-gifs/互动.gif';
import gifSleeping from './assets/pet-gifs/睡觉.gif';
import gifRemind from './assets/pet-gifs/提醒.gif';
import gifDragged from './assets/pet-gifs/拖拽.gif';

const DEFAULT_PET_GIFS: Record<string, string> = {
  idle: gifIdle,
  curious: gifCurious,
  happy: gifHappy,
  bored: gifBored,
  interactive: gifInteractive,
  sleeping: gifSleeping,
  remind: gifRemind,
  dragged: gifDragged,
};

// 单色描边 SVG 图标（通过 CSS mask 继承当前文字颜色）
const SvgIcon = ({ src, size = 16, style }: { src: string; size?: number; style?: React.CSSProperties }) => (
  <span style={{
    display: 'inline-block', flexShrink: 0,
    width: `${size}px`, height: `${size}px`,
    backgroundColor: 'currentColor',
    WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`,
    WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
    WebkitMaskSize: 'contain', maskSize: 'contain',
    WebkitMaskPosition: 'center', maskPosition: 'center',
    verticalAlign: 'middle',
    ...style,
  }} />
);

interface PetState {
  name: string;
  species: string;
  stage: 'baby' | 'youth' | 'adult';
  stats: { hunger: number; health: number; mood: number; clean: number; energy: number };
  isDead: boolean;
  isSick: boolean;
}

interface PetStateConfig {
  probability: number;
  triggerMethod: string;
  moveEnabled: boolean;  // 该状态下是否允许桌宠自动移动
  moveSpeed: number;
  moveRangePercent: number;
  moveFrequency: number;
  duration: number;
  cooldown: number;
  renderScalePercent: number;
  dialogues: string[];
  taskCompletion: { enabled: boolean; threshold: number; comparison: 'above' | 'below'; mode: 'rate' | 'count'; countN: number };
}

interface ChatMessage { role: 'user' | 'assistant'; content: string; }

type PetAnimation = 'idle' | 'happy' | 'interactive' | 'sleeping' | 'eating' | 'dragged' | 'curious' | 'peeking' | `custom:${string}`;
type SleepPhase = 'enter' | 'hold' | 'exit';

interface SleepPlaybackState {
  phase: SleepPhase;
  frameIndex: number;
}

const SLEEP_ENTER_FRAME_RATIO = 0.5;
const SLEEP_RANDOM_HOLD_MIN_MS = 5000;
const SLEEP_RANDOM_HOLD_MAX_MS = 20000;

const DEFAULT_PET_STATE_CONFIGS: Record<string, PetStateConfig> = {
  idle:        { probability: 100, triggerMethod: 'auto',     duration: 3, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: true,  moveSpeed: 3, moveRangePercent: 100, moveFrequency: 40 },
  sleeping:    { probability: 15,  triggerMethod: 'auto',     duration: 3, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false, moveSpeed: 1, moveRangePercent: 30,  moveFrequency: 10 },
  interactive: { probability: 50,  triggerMethod: 'click',    duration: 3, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false, moveSpeed: 3, moveRangePercent: 100, moveFrequency: 40 },
  dragged:     { probability: 100, triggerMethod: 'drag',     duration: 3, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false, moveSpeed: 3, moveRangePercent: 100, moveFrequency: 40 },
  curious:     { probability: 25,  triggerMethod: 'auto',     duration: 3, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: true,  moveSpeed: 5, moveRangePercent: 80,  moveFrequency: 60 },
  happy:       { probability: 30,  triggerMethod: 'auto',     duration: 3, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: true,  threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: true,  moveSpeed: 7, moveRangePercent: 100, moveFrequency: 70 },
  bored:       { probability: 10,  triggerMethod: 'auto',     duration: 3, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: true,  threshold: 20, comparison: 'below', mode: 'rate', countN: 1 }, moveEnabled: true,  moveSpeed: 2, moveRangePercent: 50,  moveFrequency: 20 },
  remind:      { probability: 100, triggerMethod: 'reminder', duration: 3, cooldown: 5000, renderScalePercent: 100, dialogues: [], taskCompletion: { enabled: false, threshold: 80, comparison: 'above', mode: 'rate', countN: 1 }, moveEnabled: false, moveSpeed: 3, moveRangePercent: 100, moveFrequency: 40 },
};

const FALLBACK_DIALOGUES = [
  '今天计划都完成了吗？不要偷懒哦！',
  '专注时间到啦，快把悬浮计时器开启吧！',
  '按住我可以把我随意在桌面上拖拽哦~',
  '累了就站起来活动一下吧，我一直在这里陪着你！',
];

const PERSONALITY_STYLE_PROMPTS: Record<string, string> = {
  '活泼可爱': '说话活泼可爱，经常用颜文字和叹号，充满元气，回复简短有趣～',
  '温柔治愈': '说话温柔如春风，语气轻柔体贴，善用安慰和鼓励，回复简短温暖。',
  '毒舌吐槽': '说话幽默犀利，有时俏皮吐槽，但本质善良暖心，回复简短有梗。',
  '睿智老成': '说话沉稳睿智，偶尔引经据典，给出深刻建议，回复简短有料。',
  '自由发挥': '',
};

// getPetStateConfigs() - deprecated, use petStateConfigs state instead

const computeTaskCompletionRate = (tasks: any[]): number => {
  if (!tasks || tasks.length === 0) return 0;
  const today = getLocalISODate();
  // 与主窗口/UI 口径一致：排除 virtual 副本任务，避免跨天副本拉低完成率
  const todayTasks = tasks.filter((t: any) => t.date === today && !String(t.id || '').startsWith('virtual-'));
  if (todayTasks.length === 0) return 0;
  return Math.round((todayTasks.filter((t: any) => t.completed).length / todayTasks.length) * 100);
};

const computeTodayCompletedCount = (tasks: any[]): number => {
  if (!tasks || tasks.length === 0) return 0;
  const today = getLocalISODate();
  return tasks.filter((t: any) => t.date === today && !String(t.id || '').startsWith('virtual-') && t.completed).length;
};

// 本地日期工具：用本地时区，避免 toISOString() 的 UTC 跨天误差（如本地周六凌晨 = UTC 周五）
const WEEKDAYS_CN = ['日', '一', '二', '三', '四', '五', '六'];
const getLocalISODate = (d: Date = new Date()): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
const getCurrentDateInfo = (): string => {
  const d = new Date();
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 星期${WEEKDAYS_CN[d.getDay()]}`;
};

const isCustomStateKey = (stateKey: string) => stateKey.startsWith('cs_') || stateKey.startsWith('custom_');

const configStateToAnimation = (stateKey: string): PetAnimation => {
  if (isCustomStateKey(stateKey)) return `custom:${stateKey}`;
  switch (stateKey) {
    case 'sleeping': return 'sleeping';
    case 'happy': return 'happy';
    case 'interactive': return 'interactive';
    case 'dragged': return 'dragged';
    case 'curious': return 'curious';
    case 'bored': return 'eating';
    case 'remind': return 'peeking';
    default: return 'idle';
  }
};

const animationToCustomAssetKey = (animation: PetAnimation): string => {
  if (animation.startsWith('custom:')) return animation.slice('custom:'.length);
  if (animation === 'eating') return 'bored';
  if (animation === 'peeking') return 'remind';
  return animation;
};

const getRandomSleepHoldMs = (baseDuration = SLEEP_RANDOM_HOLD_MIN_MS) => {
  const min = Math.max(SLEEP_RANDOM_HOLD_MIN_MS, baseDuration || 0);
  const max = Math.max(SLEEP_RANDOM_HOLD_MAX_MS, min + (SLEEP_RANDOM_HOLD_MAX_MS - SLEEP_RANDOM_HOLD_MIN_MS));
  return min + Math.floor(Math.random() * (max - min + 1));
};

// 技能说明：根据用户输入关键词，仅注入命中的技能，省 token。
// 触发格式：模型需要操作计划应用时，在回复中直接输出 [[SKILL:name|json]] 标记即可（可附一句简短说明），
// 由桌宠执行并把结果自然告知用户。
const SKILL_TRIGGER_HINT = `你能操作「J人养成计划」应用。【强制规则】用户要求创建/添加/生成任何内容时，必须立即在回复中输出 [[SKILL:name|json]] 标记执行操作，禁止只描述或询问确认。格式：[[SKILL:技能名|参数JSON]]，可在标记后附一句说明。参数见下方技能列表。`;

// 每个技能的明细 + 命中关键词（本地预筛，避免每轮全量注入；含同义词/口语/近义表达）
const SKILL_DETAILS: { name: string; keywords: string[]; detail: string }[] = [
  { name: 'query-progress', keywords: ['进度', '完成了多少', '做得怎样', '今天做了', '完成度', '做到哪', '搞得怎么样', '进行到哪', '走到哪', '查一下今天', '今天干了多少', '完成比例', '到哪步', '任务占比', '查一下昨天', '看看前天', '上周做了多少', '明天有什么', '本周进度', '上个月统计', '今年的数据', '看下昨天的', '前天做了什么', '这周进度', '那天的进度'], detail: '- query-progress：查询某天进度（参数 date，省略=今天）' },
  { name: 'create-task', keywords: ['添加', '新增', '加个', '加一', '建个任务', '待办', '记一下', '提醒我', '安排', '列个', '加任务', '写个任务', '存个', '记一笔', '补一个', '留个', '弄个任务', '建一条', '帮我记', '定个', '排个', '塞一个', '加进去', '帮我加一条', '记个事儿', '加一条待办', '帮我记一下', '加个待办', '记一下这个', '加上', '加个', '加一个', '加一条', '加上这个', '把这个加上', '每天都加', '这周都加', '每天都'], detail: '- create-task：添加待办（参数 title 必填，date 省略=今天，quadrant 必填）。批量创建：为范围内每天各调用一次，如 [[SKILL:create-task|{"title":"XX","date":"2026-08-17","quadrant":"important-not-urgent"}]][[SKILL:create-task|{"title":"XX","date":"2026-08-18","quadrant":"important-not-urgent"}]]' },
  { name: 'edit-task', keywords: ['修改', '改一下', '改成', '更新任务', '任务改成', '改任务', '调一下', '任务改', '把…改', '换一下', '重命名', '改个名', '挪一下', '调整任务', '改个日期', '改到', '把这个改一下', '任务改个名', '改到下周'], detail: '- edit-task：修改任务（title+date 定位，newTitle/newDate/newQuadrant 至少填一个）' },
  { name: 'delete-task', keywords: ['删除', '删掉', '去掉', '移除', '清掉', '取消任务', '撤掉', '干掉', '删了', '不要了', '去除', '剔除', '消掉', '扔掉', '把这个清了', '不要这条了', '把这个删了', '删掉这个', '不要这个了'], detail: '- delete-task：删除任务（title+date 定位；或 {"date":"...","all":true} 删当天全部）' },
  { name: 'complete-task', keywords: ['完成', '做完', '勾掉', '划掉', '打了', '打卡', '搞定了', '弄完了', '结束了', '收工', '标记完成', '已做完', '做完啦', '搞定', '销掉', '结了', '走完了', '搞定了这个', '这个做完了', '划掉这条', '这个搞定了', '完成了这个', '做完了'], detail: '- complete-task：标记完成（title+date 定位；或 {"date":"...","all":true} 完成当天全部）' },
  { name: 'query-stats', keywords: ['统计', '一共', '总共', '汇总', '数据', '总计', '合起来', '累计', '多少条', '数量', '概览', '回顾', '数字', '报表', '盘点', '看下总览', '帮我看看整体情况', '总结一下', '看下整体', '整体情况', '总结一下这个月', '这个月做了多少', '整体数据', '做个总结'], detail: '- query-stats：查询统计（range 可选 today/week/month/year，省略=今天）' },
  { name: 'batch-action', keywords: ['批量', '全部删除', '全部完成', '一键清', '清空', '全删', '全清', '一次性', '全标记', '整批', '全搞定', '通通删', '全部清掉', '全清了', '都勾掉', '一键搞定', '全部搞定', '统统完成', '全部划掉', '把…清空', '把…全删', '把…全完成', '清空…任务', '这周都清', '下周都清', '今天都清', '把这周清空', '把下周清空', '把今天清空'], detail: '- batch-action：批量操作（action 必填，date 必填）。action 可选：complete-all(完成全部)/delete-completed(删除已完成)/delete-all(删除全部)。date 支持：今天/明天/这周/下周/本月/下月/具体日期。示例：删除下周全部任务 → [[SKILL:batch-action|{"date":"下周","action":"delete-all"}]]；完成今天全部 → [[SKILL:batch-action|{"date":"今天","action":"complete-all"}]]；删除已完成任务 → [[SKILL:batch-action|{"action":"delete-completed"}]]' },
  { name: 'create-plan', keywords: ['计划导图', '思维导图', '目标树', '年度规划', '规划图', '脑图', '导图', '规划一下', '做个规划', '目标分解', '年度计划', '人生规划', '画个图', '结构图', '路线图', '画个计划图', '做个脑图', '建个导图'], detail: '- create-plan(思维导图)：[[SKILL:create-plan|{"name":"标题","planType":"tree","nodes":[{"content":"节点1","children":[]},{"content":"节点2","children":[{"content":"子节点","children":[]}]}]}]]' },
  { name: 'create-plan', keywords: ['时间轴', '里程碑', '节点图', '进度轴', '做个轴', '时间线', '建个时间轴', '画时间轴'], detail: '- create-plan(时间轴)：nodes每项需有content和timelinePos（从240起每隔200）。示例：[[SKILL:create-plan|{"name":"标题","planType":"timeline","nodes":[{"content":"起点","timelinePos":240},{"content":"阶段1","timelinePos":440},{"content":"终点","timelinePos":640}]}]]' },
  { name: 'create-plan', keywords: ['甘特图', '进度表', '项目进度', '排期', '工期', '任务排期', '做个甘特', '建个甘特', '画甘特'], detail: '- create-plan(甘特图)：columns是列名数组，rows是行名数组。示例：[[SKILL:create-plan|{"name":"标题","planType":"gantt","columns":["需求","开发","测试","上线"],"rows":["功能A","功能B","功能C"]}]]' },
  { name: 'create-plan', keywords: ['时间表格', '日历', '月历', '课程表', '日程表', '月份表格', '做个表格', '建个日历', '时间表'], detail: '- create-plan(时间表格，自动生成本月日历，无需传结构)：[[SKILL:create-plan|{"name":"标题","planType":"table"}]]' },
  { name: 'create-nav', keywords: ['导航', '书签', '收藏', '网址', '链接', '加个网页', '存个网址', '网页', '站点', '加网站', '收藏夹', 'url', '上网地址', '常去', '加个链接', '存个网址', '收藏这个网页', '加个书签'], detail: '- create-nav：创建导航（title+url）' },
  { name: 'open-tab', keywords: ['打开页面', '切到', '看下页面', '进入页面', '切换页面', '跳到页面', '转到页面', '回到页面', '展示页面', '翻到页面', '去到页面', '看一眼页面', '切到计划', '去看导图', '回到每日', '打开计划', '看思维导图', '去看甘特图', '切到表格', '回到首页', '看导航页', '打开书签', '去看计划表', '回到计划页', '看时间表格', '去看每日'], detail: '- open-tab：打开页面（tab 可选 daily/grand/nav/pet）' },
];

// 兜底极简清单：关键词都不命中时注入，保证模糊意图仍能触发
const SKILL_FALLBACK = `可用技能（按需触发）：query-progress(查进度) create-task(加待办) edit-task(改任务) delete-task(删任务) complete-task(标记完成) query-stats(查统计) batch-action(批量) create-plan(思维导图/时间轴/甘特图/时间表格) create-nav(导航) open-tab(开页面)。【区分】create-task 用于日常待办；create-plan 用于导图/时间轴/甘特图/时间表格，planType参数指定类型。`;

// 根据用户输入关键词挑选需要注入的技能明细；未命中任何关键词则返回兜底清单
const pickSkillsByKeywords = (text: string): string => {
  if (!text) return SKILL_FALLBACK;
  const hit = SKILL_DETAILS.filter((s) => s.keywords.some((k) => text.includes(k)));
  if (hit.length === 0) return SKILL_FALLBACK;
  return SKILL_TRIGGER_HINT + '\n可用技能：\n' + hit.map((s) => s.detail).join('\n') + '\n【区分】create-task 用于日常单条待办；create-plan 用于思维导图/时间轴/甘特图/时间表格，planType 参数指定类型，不传默认 tree。';
};

// ── 记忆提取：从对话中自动抽取知识图谱节点 ──────────────────────────────
const MEMORY_EXTRACT_PROMPT = `你是记忆提取助手。从对话提取用户长期信息。

【禁止】不记录任务、待办、计划、日程、进度等”要做的事”。

【只记录】个人长期特征：基本信息、偏好、关系、重要事件。

【分类】info/preference/relation/event。

【要求】
- 最多2条，宁缺毋滥
- label ≤8字，content ≤30字，言简意赅，不加修饰
- 同主题合并，relatedLabels关联已有节点
- 时间写绝对日期

【输出】JSON格式：
{“memories”:[{“type”:”preference”,”label”:”标题”,”content”:”描述”,”relatedLabels”:[]}]}
无可记返回 {“memories”:[]}`;

// 高价值关键词：用户消息命中任一即立即触发提取（受防抖保护）
const HIGH_VALUE_KEYWORDS: string[] = [
  '我喜欢', '我不喜欢', '讨厌', '爱好', '爱吃的', '爱喝',
  '我的朋友', '我朋友', '我同事', '我同学', '我家人', '我男朋友', '我女朋友', '我老婆', '我老公',
  '我的计划', '我的目标', '打算', '想要', '想做',
  '我开心', '我难过', '我压力', '我焦虑', '我生气', '我害怕',
  '我的生日', '纪念日', '我的职业', '我的工作', '我的公司', '我的学校',
  '我叫', '我的名字', '我住在', '我来自',
];

const EXTRACT_DEBOUNCE_MS = 3000; // 防抖间隔：3秒内不重复提取
const EXTRACT_TIME_KEY = 'pet_last_extract_time'; // localStorage 键

const DesktopPet: React.FC = () => {
  const [_pet, setPet] = useState<PetState | null>(null);
  const [bubbleText, setBubbleText] = useState<string>('...');
  const [showBubble, setShowBubble] = useState(false);
  const [animation, setAnimationState] = useState<PetAnimation>('idle');
  const [reminderPlayCount, setReminderPlayCount] = useState(0); // Force re-render to restart GIF each loop iteration
  const [edgeState, setEdgeState] = useState<'none' | 'left' | 'right' | 'top'>('none');
  const [facingLeft, setFacingLeft] = useState(false);
  const [sleepPlayback, setSleepPlayback] = useState<SleepPlaybackState | null>(null);
  const [sleepFrames, setSleepFrames] = useState<DecodedGifFrame[]>([]);
  // 当前宠物素材的真实宽高；窗口尺寸按真实比例算，避免窄图被套进大正方形导致两侧空白
  const [assetNaturalSize, setAssetNaturalSize] = useState({ width: 120, height: 120 });

  // Pet state configs loaded from file storage
  const [petStateConfigs, setPetStateConfigs] = useState<Record<string, PetStateConfig>>({ ...DEFAULT_PET_STATE_CONFIGS });
  // Custom pet images loaded from file storage
  const [petImages, setPetImages] = useState<Record<string, string>>({ ...DEFAULT_PET_GIFS });
  // Custom states with labels (for context menu)
  const [customStatesList, setCustomStatesList] = useState<Array<{key: string; label: string}>>([]);

  // Load configs and images from file storage on mount
  useEffect(() => {
    const loadFromStorage = async () => {
      try {
        const configs = await petStorage.loadPetStateConfigs<Record<string, any>>();
        if (configs) {
          const merged: Record<string, PetStateConfig> = { ...DEFAULT_PET_STATE_CONFIGS };
          for (const [k, v] of Object.entries(configs)) {
            const cfg = v as any;
            const base = DEFAULT_PET_STATE_CONFIGS[k] || DEFAULT_PET_STATE_CONFIGS.idle;
            let duration = cfg.duration ?? base.duration;
            if (duration > 100) {
              duration = 3;
            }
            merged[k] = {
              ...base,
              ...cfg,
              duration,
              renderScalePercent: Math.max(0, Number(cfg.renderScalePercent ?? base.renderScalePercent ?? 100) || 0),
              triggerMethod: cfg.triggerMethod || cfg.triggerMethods?.[0] || base.triggerMethod || 'auto',
              taskCompletion: {
                ...base.taskCompletion,
                ...(cfg.taskCompletion || {}),
              },
            };
          }
          setPetStateConfigs(merged);
        }
      } catch {}

      try {
        const customStates = await petStorage.loadCustomStates<Array<{key: string; label: string}>>();
        const allKeys = ['idle', 'sleeping', 'interactive', 'dragged', 'curious', 'happy', 'bored', 'remind'];
        if (customStates) {
          allKeys.push(...customStates.map(c => c.key));
          setCustomStatesList(customStates.map(c => ({ key: c.key, label: c.label || c.key })));
        }
        const images = await petStorage.loadAllCustomPetImages(allKeys);
        setPetImages(prev => ({
          ...prev,
          ...images,
          ...Object.fromEntries(
            allKeys.filter(k => !images[k]).map(k => [k, DEFAULT_PET_GIFS[k] || ''])
          ),
        }));
      } catch {}

      try {
        const knowledgeNodes = await petStorage.loadKnowledgeNodes<any[]>();
        if (knowledgeNodes && Array.isArray(knowledgeNodes)) {
          knowledgeNodesRef.current = knowledgeNodes;
        }
      } catch {}
    };
    loadFromStorage();
  }, []);

  // Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showChatInput, setShowChatInput] = useState(false);
  // 聊天输入框引用：发送后清空内容时用于把自动增高的高度复位为单行
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  // 动态测量气泡/输入条真实高度：窗口高度跟内容走，避免裁剪或挤压宠物
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const chatBarRef = useRef<HTMLDivElement | null>(null);
  const [bubbleMeasuredHeight, setBubbleMeasuredHeight] = useState(0);
  const [chatBarMeasuredHeight, setChatBarMeasuredHeight] = useState(44);
  // 桌宠指令结果回传的等待队列：requestId -> resolve
  const pendingResultsRef = useRef<Record<string, (r: { ok: boolean; message: string }) => void>>({});
  const petPointerInsideRef = useRef(false);
  const petPointerRestoreTimerRef = useRef<number | null>(null);
  // 对话气泡自动收起的定时器
  const bubbleTimerRef = useRef<number | null>(null);
  // 记忆提取：待提取的对话缓冲区 & 提取阈值
  const memoryBufferRef = useRef<ChatMessage[]>([]);
  const knowledgeNodesRef = useRef<any[]>([]);
  const extractThresholdRef = useRef(5); // 默认5轮，挂载时从 localStorage 读取
  // 实时跟踪当前动画状态，供定时器回调读取最新值（避免闭包捕获陈旧 animation）
  const animationRef = useRef<PetAnimation>('idle');

  // 订阅主窗回传的指令执行结果（Electron IPC + BroadcastChannel/localStorage 兜底）
  useEffect(() => {
    const handleResult = (result: any) => {
      const resolve = pendingResultsRef.current[result?.requestId];
      if (resolve) {
        delete pendingResultsRef.current[result.requestId];
        resolve({ ok: result.ok, message: result.message });
      }
    };

    const cleanup = window.electronAPI?.onPetCommandResult(handleResult);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('pet-command-result');
      channel.onmessage = (event) => handleResult(event.data);
    } catch {}

    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'pet-command-result' || !event.newValue) return;
      try { handleResult(JSON.parse(event.newValue)); } catch {}
    };
    window.addEventListener('storage', onStorage);

    return () => {
      cleanup && cleanup();
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const isDragging = useRef(false);
  // 记录 mousedown 起点，用于判断是否真正拖拽（超过阈值才算）
  const dragStartRef = useRef({ x: 0, y: 0 });
  // 是否处于“按下但未移动”的待定状态：只有真正按下过鼠标，mousemove 才进入拖拽阈值判定，
  // 否则 window 上的 mousemove 常驻，鼠标一靠近就会误触拖拽
  const dragPendingRef = useRef(false);
  // 刚发生过真实拖拽：用于吞掉松手后紧随的那次 onClick，避免拖完又触发互动
  const justDraggedRef = useRef(false);
  // 上一次拖拽帧的屏幕坐标，用于计算帧间增量
  const dragLastScreenRef = useRef({ x: 0, y: 0 });
  // 本次拖拽是否命中了“触发方式=拖拽”的状态；只有命中时松手才恢复 idle
  const dragTriggeredStateRef = useRef(false);
  const scaledWidthRef = useRef(250);
  const dragFacingOverrideRef = useRef<boolean | null>(null);
  const lastTriggerTimesRef = useRef<Record<string, number>>({});
  // 任务率状态计数进度:count 模式记录上次触发时的今日完成数
  const taskCompleteTrackRef = useRef<Record<string, { baseCount: number }>>({});
  const reminderLoopTimerRef = useRef<number | null>(null);
  const reminderLockRef = useRef<{ taskDate?: string; taskId?: string } | null>(null);

  const syncFacingWithScreenSide = useCallback(async () => {
    if (dragFacingOverrideRef.current !== null) return;
    if (!window.electronAPI) return;
    const { width: screenW } = await window.electronAPI.getScreenSize();
    const { x } = await window.electronAPI.getWindowPos();
    setFacingLeft(x + scaledWidthRef.current / 2 < screenW / 2);
  }, []);
  const tasksDataRef = useRef<any[]>([]);
  const animationTimerRef = useRef<number | null>(null);
  const sleepSessionRef = useRef(0);
  const sleepHoldBaseMsRef = useRef(DEFAULT_PET_STATE_CONFIGS.sleeping.duration);

  // 宠物设置（从文件存储加载）
  const [petNameState, setPetNameState] = useState<string>('墨团');
  const [personalityStyleState, setPersonalityStyleState] = useState<string>('活泼可爱');
  const [promptState, setPromptState] = useState<string>('你是一只小黑猫，说话喜欢带\'喵\'字和颜文字，喜欢鼓励主人努力完成计划！');
  const [apiUrlState, setApiUrlState] = useState<string>('https://api.deepseek.com/v1');
  const [apiKeyState, setApiKeyState] = useState<string>('');
  const [modelState, setModelState] = useState<string>('deepseek-chat');
  const [temperatureState, setTemperatureState] = useState<string>('0.7');
  const [maxTokensState, setMaxTokensState] = useState<string>('200');
  const [topPState, setTopPState] = useState<string>('1');
  const [presencePenaltyState, setPresencePenaltyState] = useState<string>('0');
  const [frequencyPenaltyState, setFrequencyPenaltyState] = useState<string>('0');
  const [memoryCountState, setMemoryCountState] = useState<number>(10);
  const [speechIntervalState, setSpeechIntervalState] = useState<number>(600);
  const [themeState, setThemeState] = useState<'light' | 'dark'>('light');

  // 从文件存储加载宠物设置
  useEffect(() => {
    petStorage.loadPetSettings().then(settings => {
      setPetNameState(settings.petName);
      setPersonalityStyleState(settings.personalityStyle);
      setPromptState(settings.prompt);
      setApiUrlState(settings.apiUrl);
      setApiKeyState(settings.apiKey);
      setModelState(settings.model);
      setTemperatureState(settings.temperature);
      setMaxTokensState(settings.maxTokens);
      setTopPState(settings.topP);
      setPresencePenaltyState(settings.presencePenalty);
      setFrequencyPenaltyState(settings.frequencyPenalty);
      setMemoryCountState(settings.memoryCount);
      setSpeechIntervalState(settings.speechInterval);
    });

    petStorage.loadAppSettings().then(settings => {
      setThemeState(settings.theme);
    });

    // 监听来自其他窗口的设置变化（同步）
    const cleanupPet = window.electronAPI?.onPetSettingsChanged((settings) => {
      if (settings.petName !== undefined) setPetNameState(settings.petName);
      if (settings.personalityStyle !== undefined) setPersonalityStyleState(settings.personalityStyle);
      if (settings.prompt !== undefined) setPromptState(settings.prompt);
      if (settings.apiUrl !== undefined) setApiUrlState(settings.apiUrl);
      if (settings.apiKey !== undefined) setApiKeyState(settings.apiKey);
      if (settings.model !== undefined) setModelState(settings.model);
      if (settings.temperature !== undefined) setTemperatureState(settings.temperature);
      if (settings.maxTokens !== undefined) setMaxTokensState(settings.maxTokens);
      if (settings.topP !== undefined) setTopPState(settings.topP);
      if (settings.presencePenalty !== undefined) setPresencePenaltyState(settings.presencePenalty);
      if (settings.frequencyPenalty !== undefined) setFrequencyPenaltyState(settings.frequencyPenalty);
      if (settings.memoryCount !== undefined) setMemoryCountState(settings.memoryCount);
      if (settings.speechInterval !== undefined) setSpeechIntervalState(settings.speechInterval);
    });

    const cleanupApp = window.electronAPI?.onAppSettingsChanged((settings) => {
      if (settings.theme !== undefined) setThemeState(settings.theme);
    });

    return () => {
      cleanupPet?.();
      cleanupApp?.();
    };
  }, []);

  const petName = () => petNameState;

  // 读取知识图谱节点，整理成可读文本（含节点间连线关系）注入聊天 system prompt，
  // 这样用户手动添加的事项（如"8月8日打车"）在询问"今天有啥事项"时模型能检索到，
  // 且节点之间的关联（如"目标X 与 人物Y 有关"）也会被模型当作关系上下文使用。
  const getKnowledgeContextText = () => {
    try {
      const nodes = knowledgeNodesRef.current;
      if (!Array.isArray(nodes) || nodes.length === 0) return '';
      // 按最后提及时间降序（近期记忆优先），event 类型仍优先；其余按原序
      const rank = (n: any) => {
        const typeRank = n.type === 'event' ? 0 : n.type === 'custom' ? 1 : 2;
        const lastMentioned = n.lastMentionedAt || 0;
        return typeRank * 1e12 - lastMentioned; // 类型优先 + 时间衰减
      };
      const sorted = [...nodes].sort((a, b) => rank(a) - rank(b)).slice(0, 60);
      const labelById = new Map<string, string>();
      nodes.forEach(n => labelById.set(n.id, n.label || n.id));
      const lines = sorted
        .map((n) => {
          const base = `- [${n.type || 'info'}] ${n.label || ''}：${n.content || ''}`;
          const rels = (Array.isArray(n.connections) ? n.connections : [])
            .map((cid: string) => labelById.get(cid))
            .filter(Boolean);
          return rels.length > 0 ? `${base}（关联：${rels.join('、')}）` : base;
        })
        .join('\n');
      return `\n\n【用户知识图谱中已记录的事项与记忆】（由用户维护。回答相关问题时请参考；括号内"关联"表示节点间的连线关系，若用户的问题涉及某节点的关联节点，请结合关联信息综合回答）\n${lines}`;
    } catch {
      return '';
    }
  };

  const buildSystemPrompt = (userText?: string) => {
    const name = petName();
    const style = personalityStyleState;
    // 默认人设与「宠物AI设定」面板一致；用户改过则使用文件存储里保存的值
    const basePrompt = promptState;
    // If style matches a known preset key use its mapped hint; otherwise use the free-text value directly
    const styleHint = style in PERSONALITY_STYLE_PROMPTS ? PERSONALITY_STYLE_PROMPTS[style] : (style ? `说话风格：${style}` : '');
    // 始终把当前真实日期+星期注入系统提示，否则模型只能瞎猜（如把周六当成周五）
    // 加上本周日期参照表，帮AI准确计算"下周二""后天"等相对日期
    const today = new Date();
    const dow = today.getDay(); // 0=Sun
    const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const weekTable = Array.from({ length: 7 }, (_, i) => {
      const diff = i - (dow === 0 ? 6 : dow - 1); // 周一为基准
      const d = new Date(today);
      d.setDate(today.getDate() + diff);
      return `${getLocalISODate(d)}(${weekDays[i]})`;
    });
    const parts = [
      `你的名字是${name}。`,
      `当前时间：${getCurrentDateInfo()}（${getLocalISODate()}）`,
      `【本周日期参照（周一到周日）】${weekTable.join('、')}。计算"下周二""后天"等相对日期时请以此为准。`,
      styleHint,
      basePrompt
    ].filter(Boolean);
    // 技能说明：按当前用户消息关键词筛选注入，命中才给明细，否则给极简兜底清单，省 token
    parts.push(pickSkillsByKeywords(userText || ''));
    // 注入知识图谱，使模型能回答用户手动维护的事项/记忆
    const kg = getKnowledgeContextText();
    if (kg) parts.push(kg);
    return parts.join(' ');
  };

  // 生成唯一请求 id
  const genSkillId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // 本地计算某天任务进度（默认今天），无需走 IPC
  const computeProgress = (date?: string) => {
    const tasks = tasksDataRef.current || [];
    const today = getLocalISODate();
    const target = (date && date !== 'today' && date !== '今天' && date !== '本周') ? date : today;
    const dayTasks = tasks.filter((t) => t.date === target);
    if (dayTasks.length === 0) return `「${target}」还没有任务哦。`;
    const done = dayTasks.filter((t) => t.completed).length;
    const rate = Math.round((done / dayTasks.length) * 100);
    const pending = dayTasks.filter((t) => !t.completed).map((t) => t.title);
    return `「${target}」共 ${dayTasks.length} 个任务，已完成 ${done} 个（${rate}%），待办：${pending.join('、') || '无'}`;
  };

  // 本地计算统计数据（按范围），无需走 IPC
  const computeStats = (range?: string) => {
    const tasks = tasksDataRef.current || [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let filtered: any[] = [];

    if (range === 'week') {
      const weekStart = new Date(today);
      weekStart.setDate(today.getDate() - today.getDay() + 1);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);
      filtered = tasks.filter((t) => {
        const d = new Date(t.date);
        return d >= weekStart && d <= weekEnd;
      });
    } else if (range === 'month') {
      const monthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
      filtered = tasks.filter((t) => t.date?.startsWith(monthStr));
    } else if (range === 'year') {
      const yearStr = `${today.getFullYear()}`;
      filtered = tasks.filter((t) => t.date?.startsWith(yearStr));
    } else {
      // 默认 today
      const todayStr = getLocalISODate();
      filtered = tasks.filter((t) => t.date === todayStr);
    }

    if (filtered.length === 0) return `「${range || '今天'}」还没有任务哦。`;
    const total = filtered.length;
    const completed = filtered.filter((t) => t.completed).length;
    const rate = Math.round((completed / total) * 100);
    const quadrantCount = {
      '重要紧急': filtered.filter((t) => t.quadrant === 'urgent-important').length,
      '重要不紧急': filtered.filter((t) => t.quadrant === 'important-not-urgent').length,
      '紧急不重要': filtered.filter((t) => t.quadrant === 'urgent-not-important').length,
      '不重要不紧急': filtered.filter((t) => t.quadrant === 'not-important-not-urgent').length,
    };
    return `「${range || '今天'}」统计：共 ${total} 个任务，已完成 ${completed} 个（${rate}%）；象限分布：重要紧急 ${quadrantCount['重要紧急']} / 重要不紧急 ${quadrantCount['重要不紧急']} / 紧急不重要 ${quadrantCount['紧急不重要']} / 不重要不紧急 ${quadrantCount['不重要不紧急']}`;
  };

  // 通过 IPC 让主窗执行创建/切换类指令，并返回结果；BroadcastChannel/localStorage 用于兜底跨窗口通信
  const runIpcsSkill = (type: string, params: Record<string, any>): Promise<{ ok: boolean; message: string }> => {
    const requestId = genSkillId();
    return new Promise((resolve) => {
      pendingResultsRef.current[requestId] = resolve;
      const action = { type, requestId, ...params };
      window.electronAPI?.sendWidgetAction?.(action);
      try {
        const channel = new BroadcastChannel('pet-widget-action');
        channel.postMessage(action);
        channel.close();
      } catch {}
      try {
        localStorage.setItem('pet-widget-action', JSON.stringify({ ...action, _ts: Date.now() }));
      } catch {}
      // 超时兜底，避免界面卡在发送中
      window.setTimeout(() => {
        if (pendingResultsRef.current[requestId]) {
          delete pendingResultsRef.current[requestId];
          resolve({ ok: false, message: '操作超时，请重试' });
        }
      }, 8000);
    });
  };

  // 解析并执行回复中的 [[SKILL:name|json]] 标记，返回清理后的文本与执行日志
  const runSkillsInText = async (text: string): Promise<{ cleanText: string; logs: string[] }> => {
    const logs: string[] = [];
    let clean = text;
    const re = /\[\[SKILL:([a-zA-Z0-9_-]+)\|([\s\S]*?)\]\]/g;
    let m: RegExpExecArray | null;
    const found: { name: string; raw: string; full: string }[] = [];
    while ((m = re.exec(text)) !== null) found.push({ name: m[1], raw: m[2], full: m[0] });
    console.log('[Skill Debug] 回复文本:', text);
    console.log('[Skill Debug] 匹配到的skill标记:', found);
    for (const f of found) {
      let params: Record<string, any> = {};
      try { params = f.raw ? JSON.parse(f.raw) : {}; } catch { params = {}; }
      let log: string | null = null;
      if (f.name === 'query-progress') {
        log = computeProgress(params.date);
      } else if (f.name === 'query-stats') {
        log = computeStats(params.range);
      } else if (f.name === 'create-task') {
        const r = await runIpcsSkill('create-task', params);
        log = r.message;
      } else if (f.name === 'edit-task') {
        const r = await runIpcsSkill('edit-task', params);
        log = r.message;
      } else if (f.name === 'create-plan') {
        const r = await runIpcsSkill('create-plan', params);
        log = r.message;
      } else if (f.name === 'create-nav') {
        const r = await runIpcsSkill('create-nav', params);
        log = r.message;
      } else if (f.name === 'open-tab') {
        const r = await runIpcsSkill('open-tab', params);
        log = r.message;
      } else if (f.name === 'delete-task') {
        const r = await runIpcsSkill('delete-task', params);
        log = r.message;
      } else if (f.name === 'complete-task') {
        const r = await runIpcsSkill('complete-task', params);
        log = r.message;
      } else if (f.name === 'batch-action') {
        const r = await runIpcsSkill('batch-action', params);
        log = r.message;
      }
      if (log) logs.push(log);
      clean = clean.split(f.full).join('');
    }
    return { cleanText: clean.trim(), logs };
  };

  // ── 记忆提取：判断是否需要触发 ─────────────────────────────────────
  const shouldTriggerExtract = (hitKeyword: boolean): boolean => {
    const now = Date.now();
    const lastExtract = parseInt(localStorage.getItem(EXTRACT_TIME_KEY) || '0');
    // 防抖：3秒内不重复提取
    if (now - lastExtract < EXTRACT_DEBOUNCE_MS) return false;
    // 关键词命中：立即触发
    if (hitKeyword) return true;
    // 兜底：缓冲区累积达到阈值（轮数 × 2 = 消息条数）
    if (memoryBufferRef.current.length >= extractThresholdRef.current * 2) return true;
    return false;
  };

  // ── 记忆提取：调 API 抽取节点并合并到知识图谱 ─────────────────────
  const extractAndMergeMemory = async (messages: ChatMessage[]) => {
    try {
      const apiUrl = apiUrlState.replace(/\/+$/, '');
      const apiKey = apiKeyState;
      const model = modelState;

      // 1. 将对话格式化为提取 prompt 的输入
      const dialogueText = messages.map(m => `${m.role === 'user' ? '用户' : '宠物'}：${m.content}`).join('\n');
      const latestKnowledgeNodes = await petStorage.loadKnowledgeNodes<any[]>();
      if (latestKnowledgeNodes && Array.isArray(latestKnowledgeNodes)) {
        knowledgeNodesRef.current = latestKnowledgeNodes;
      }
      // 把现有图谱节点的 label+content 也传给模型，方便它输出 relatedLabels 做自动关联
      // 按最后提及时间降序排列（近期节点优先）
      const existingNodes: Array<{ id: string; type: string; label: string; content: string; x: number; y: number; connections: string[]; lastMentionedAt?: number }> = [...knowledgeNodesRef.current];
      const sortedNodes = [...existingNodes].sort((a, b) => (b.lastMentionedAt || 0) - (a.lastMentionedAt || 0));
      const nodeSummary = sortedNodes.length > 0
        ? `\n\n【已有节点（优先复用近期节点，格式为"label(type):content"）】\n${sortedNodes.slice(0, 20).map(n => `"${n.label}"(${n.type}):${n.content || '无'}`).join('\n')}`
        : '';

      // 注入当前真实日期，使模型能把"今天/明天/大后天"等相对时间换算成绝对年月日
      const dateHint = `\n【当前真实日期】${getCurrentDateInfo()}（${getLocalISODate()}）。若对话中出现今天/明天/后天/大后天/X月X日/下周等时间，请换算成绝对日期（年-月-日）再写入 label 和 content，不要只记"今天/明天"等相对词。`;

      const resp = await fetch(`${apiUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: MEMORY_EXTRACT_PROMPT + dateHint + nodeSummary },
            { role: 'user', content: dialogueText },
          ],
          max_tokens: 400,
          temperature: 0.3, // 低温度保证结构化输出稳定
        }),
      });

      const data = await resp.json();
      const raw = data.choices?.[0]?.message?.content || '';
      // 提取 JSON（模型可能包裹在 ```json ... ``` 中）
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return;
      const result = JSON.parse(jsonMatch[0]);
      const newMemories: Array<{ type: string; label: string; content: string; relatedLabels?: string[] }> = result.memories || [];
      if (newMemories.length === 0) return;

      // 2. 合并到现有图谱：
      //   - newMemories 内部先按 label 去重（避免模型一次返回重复条目）
      //   - 与已有节点 label 精确匹配或同类型包含匹配时，更新内容而非新建（避免同主题拆成多条）
      const merged = [...existingNodes];
      const labelToId: Record<string, string> = {};
      merged.forEach(n => { labelToId[n.label] = n.id; });

      const seenLabels = new Set<string>();
      const deduped = newMemories.filter(m => {
        const k = (m.label || '').trim();
        if (!k || seenLabels.has(k)) return false;
        seenLabels.add(k);
        return true;
      });

      for (const mem of deduped) {
        const normLabel = (mem.label || '').trim();
        const existingIdx = merged.findIndex(n =>
          n.label === normLabel ||
          (n.type === mem.type && (n.label.includes(normLabel) || normLabel.includes(n.label))),
        );
        if (existingIdx >= 0) {
          // 更新已有节点内容（不覆盖连接关系），刷新最后提及时间
          merged[existingIdx] = { ...merged[existingIdx], content: mem.content || merged[existingIdx].content, lastMentionedAt: Date.now() };
        } else {
          const newId = 'n_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
          merged.push({
            id: newId,
            type: (['info', 'preference', 'event', 'relation', 'custom'] as const).includes(mem.type as any)
              ? mem.type as any : 'custom',
            label: mem.label,
            content: mem.content || '',
            x: 60 + Math.random() * 400,
            y: 60 + Math.random() * 300,
            connections: [],
            lastMentionedAt: Date.now(),
          });
          labelToId[mem.label] = newId;
        }
      }

      // 3. 根据 relatedLabels 自动建立连接
      for (const mem of newMemories) {
        const myId = labelToId[mem.label];
        if (!myId || !mem.relatedLabels) continue;
        for (const relLabel of mem.relatedLabels) {
          const targetId = labelToId[relLabel];
          if (!targetId || targetId === myId) continue;
          // 双向添加连接
          const myNode = merged.find(n => n.id === myId);
          const targetNode = merged.find(n => n.id === targetId);
          if (myNode && !myNode.connections.includes(targetId)) myNode.connections.push(targetId);
          if (targetNode && !targetNode.connections.includes(myId)) targetNode.connections.push(myId);
        }
      }

      // 4. 持久化到文件存储
      knowledgeNodesRef.current = merged;
      await petStorage.saveKnowledgeNodes(merged);
      // 5. 清空缓冲区
      memoryBufferRef.current = [];
    } catch (e) {
      // 提取失败不影响主对话，静默吞掉
      console.warn('[记忆提取] 失败:', e);
    }
  };

  const clearAnimationTimer = useCallback(() => {
    if (animationTimerRef.current !== null) {
      window.clearTimeout(animationTimerRef.current);
      animationTimerRef.current = null;
    }
  }, []);

  const getCustomAssetForAnimation = useCallback((targetAnimation: PetAnimation) => {
    const key = animationToCustomAssetKey(targetAnimation);
    // 若该状态图片为空字符串（用户删除了形象），则视为空
    if (petImages[key] === '') return null;
    // 从 state 中读取用户自定义图片；读不到时回退到打包的内置默认 GIF
    return petImages[key] || DEFAULT_PET_GIFS[key] || null;
  }, [petImages]);

  const setAnimation = useCallback((nextAnimation: PetAnimation, sleepHoldBaseMs = DEFAULT_PET_STATE_CONFIGS.sleeping.duration) => {
    clearAnimationTimer();
    sleepSessionRef.current += 1;
    if (nextAnimation === 'sleeping') {
      sleepHoldBaseMsRef.current = sleepHoldBaseMs;
      setSleepPlayback({ phase: 'enter', frameIndex: 0 });
    } else {
      setSleepPlayback(null);
    }
    setAnimationState(nextAnimation);
  }, [clearAnimationTimer]);

  // 同步 animationRef，确保定时器/异步回调始终能读到最新状态
  useEffect(() => {
    animationRef.current = animation;
  }, [animation]);

  const startReminderLoop = useCallback((anim: PetAnimation, repeatCount: number, cooldownMs: number) => {
    if (reminderLoopTimerRef.current !== null) return; // 已在循环中

    const animPlayMs = 2000;
    let remaining = repeatCount;

    const playNext = () => {
      if (remaining <= 0) {
        reminderLoopTimerRef.current = null;
        if (reminderLockRef.current) return;
        setAnimation('idle');
        setReminderPlayCount(0);
        return;
      }

      // 播放当前次
      setAnimationState(anim);
      setReminderPlayCount(c => c + 1);
      remaining--;

      // 等动画播放完
      reminderLoopTimerRef.current = window.setTimeout(() => {
        // 回到 idle（冷却期间保持待机）
        if (!reminderLockRef.current) {
          setAnimation('idle');
          setReminderPlayCount(0);
        }

        // 如果还有剩余次数，等完整 cooldown 后再播放下一次
        if (remaining > 0) {
          reminderLoopTimerRef.current = window.setTimeout(() => {
            playNext();
          }, cooldownMs);
        } else {
          reminderLoopTimerRef.current = null;
        }
      }, animPlayMs) as unknown as number;
    };

    playNext();
  }, [setAnimation]);

  const stopReminderLoop = useCallback(() => {
    if (reminderLoopTimerRef.current !== null) {
      window.clearInterval(reminderLoopTimerRef.current);
      reminderLoopTimerRef.current = null;
    }
  }, []);

  const scheduleAnimationReset = useCallback((anim: PetAnimation, repeatCount: number, cooldownMs: number) => {
    clearAnimationTimer();
    if (repeatCount <= 0) return; // 0 = stay in state, no auto-reset

    // 单次动画播放时长：固定 2 秒，之后进入 idle 等待剩余冷却
    const animPlayMs = 2000;
    let remaining = repeatCount;

    const playNext = () => {
      if (remaining <= 0) {
        if (reminderLockRef.current) return;
        setAnimation('idle');
        setReminderPlayCount(0);
        return;
      }

      // 播放当前次
      setAnimationState(anim);
      setReminderPlayCount(c => c + 1);
      remaining--;

      // 等动画播放完 animPlayMs
      animationTimerRef.current = window.setTimeout(() => {
        // 回到 idle（冷却期间保持待机）
        if (!reminderLockRef.current) {
          setAnimation('idle');
          setReminderPlayCount(0);
        }

        // 如果还有剩余次数，等完整 cooldown 后再播放下一次
        if (remaining > 0) {
          animationTimerRef.current = window.setTimeout(() => {
            playNext();
          }, cooldownMs);
        }
      }, animPlayMs);
    };

    playNext();
  }, [clearAnimationTimer, setAnimation]);

  const playAnimation = useCallback((nextAnimation: PetAnimation, repeatCount: number, cooldownMs: number) => {
    setAnimation(nextAnimation, 0);
    if (nextAnimation === 'sleeping' && getCustomAssetForAnimation('sleeping')) return;
    scheduleAnimationReset(nextAnimation, repeatCount, cooldownMs);
  }, [getCustomAssetForAnimation, scheduleAnimationReset, setAnimation]);

  const playTriggeredState = useCallback((triggerMethod: string, options?: { holdUntilManualReset?: boolean }) => {
    const configs = petStateConfigs;
    const now = Date.now();
    // 点击触发时：interactive 只有未被用户显式配置（即仍是默认"点击"）时，
    // 才会在“其他状态显式设为点击”时被排除，避免默认互动抢走用户特意选的状态；
    // 若用户显式把互动也设为点击，互动应正常参与随机
    // Check if 'interactive' was explicitly configured by user (non-default key present in petStateConfigs)
    const interactiveExplicit = !!(petStateConfigs && petStateConfigs.interactive);
    const hasOtherClick = triggerMethod === 'click'
      && !interactiveExplicit
      && Object.keys(configs).some(k => k !== 'interactive' && configs[k].triggerMethod === 'click');
    // 先排除冷却中的状态，再从剩余里加权随机选取
    const pool: [string, PetStateConfig][] = [];
    for (const [key, cfg] of Object.entries(configs)) {
      if (cfg.triggerMethod !== triggerMethod) continue;
      if (hasOtherClick && key === 'interactive') continue;
      const lastTime = lastTriggerTimesRef.current[key] || 0;
      if (cfg.cooldown > 0 && now - lastTime < cfg.cooldown) continue; // 冷却中，跳过
      for (let i = 0; i < cfg.probability; i++) pool.push([key, cfg]);
    }
    if (pool.length === 0) return false;

    const [stateKey, cfg] = pool[Math.floor(Math.random() * pool.length)];
    lastTriggerTimesRef.current[stateKey] = now;
    const customDialogues = (cfg.dialogues || []).filter(d => d.trim());
    if (customDialogues.length > 0) showMessage(customDialogues[Math.floor(Math.random() * customDialogues.length)]);
    const targetAnimation = configStateToAnimation(stateKey);
    const repeatCount = cfg.duration;
    const cooldownMs = cfg.cooldown;
    if (options?.holdUntilManualReset) {
      setAnimation(targetAnimation, 0);
    } else {
      playAnimation(targetAnimation, repeatCount, cooldownMs);
    }
    return true;
  }, [playAnimation, setAnimation]);



  const sendMessage = async () => {
    const text = chatInput.trim();
    if (!text || isSending) return;
    setChatInput('');
    // 清空后把自动增高的输入框收回单行
    if (chatInputRef.current) chatInputRef.current.style.height = 'auto';
    const newMessages: ChatMessage[] = [...chatMessages, { role: 'user', content: text }];
    setChatMessages(newMessages);
    setIsSending(true);
    try {
      const apiUrl = apiUrlState.replace(/\/+$/, '');
      const apiKey = apiKeyState;
      const model = modelState;
      try {
        const latestKnowledgeNodes = await petStorage.loadKnowledgeNodes<any[]>();
        if (latestKnowledgeNodes && Array.isArray(latestKnowledgeNodes)) {
          knowledgeNodesRef.current = latestKnowledgeNodes;
        }
      } catch {}
      // 模型参数：优先用用户在「宠物AI设定」面板保存的值，未设置则回退到面板默认值
      const temperature = parseFloat(temperatureState);
      const maxTokens = parseInt(maxTokensState, 10);
      const topP = parseFloat(topPState);
      const presencePenalty = parseFloat(presencePenaltyState);
      const frequencyPenalty = parseFloat(frequencyPenaltyState);
      const memCount = memoryCountState;
      // 记忆条数按「轮」计：1 轮 = 1 条 user + 1 条 assistant = 2 条消息，故乘以 2
      const context = newMessages.slice(-memCount * 2);
      const resp = await fetch(`${apiUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: buildSystemPrompt(text) }, ...context],
          max_tokens: maxTokens,
          temperature,
          top_p: topP,
          presence_penalty: presencePenalty,
          frequency_penalty: frequencyPenalty,
        }),
      });
      const data = await resp.json();
      const reply = data.choices?.[0]?.message?.content || '...';
      // 解析并执行回复中的技能标记（创建任务/计划/导航、查询进度、切换页面）
      const { cleanText, logs } = await runSkillsInText(reply);
      const finalText = logs.length
        ? (logs.map((l) => `🛠 ${l}`).join('\n') + (cleanText ? '\n' + cleanText : ''))
        : (cleanText || reply);
      setChatMessages(prev => [...prev, { role: 'assistant', content: finalText }]);
      // AI 回复保持显示不消失，直到下次 AI 回复覆盖内容；用户取消输入栏时 3 秒后消失
      showMessage(finalText, 0);

      // ── 记忆提取：对话完成后检查是否触发 ──
      // Skill操作（创建/修改/删除任务等）不记录到记忆图谱，只记录有长期价值的对话
      const hasSkillOperation = /\[\[SKILL:[a-zA-Z0-9_-]+\|[\s\S]*?\]\]/.test(text) || logs.length > 0;
      if (!hasSkillOperation) {
        const hitKeyword = HIGH_VALUE_KEYWORDS.some(k => text.includes(k));
        memoryBufferRef.current.push(
          { role: 'user', content: text },
          { role: 'assistant', content: finalText },
        );
        if (shouldTriggerExtract(hitKeyword)) {
          localStorage.setItem(EXTRACT_TIME_KEY, String(Date.now()));
          // 异步提取，不阻塞 UI
          extractAndMergeMemory([...memoryBufferRef.current]).catch(() => {});
        }
      }
    } catch {
      setChatMessages(prev => [...prev, { role: 'assistant', content: `诶？连不上网呢... 去宠物AI设定检查一下配置吧 ><` }]);
    } finally {
      setIsSending(false);
    }
  };


  useEffect(() => {
    return () => clearAnimationTimer();
  }, [clearAnimationTimer]);

  // 记忆提取：初始化阈值（记忆轮数的 50%）
  useEffect(() => {
    extractThresholdRef.current = Math.min(8, Math.max(2, Math.floor(memoryCountState * 0.3)));
  }, [memoryCountState]);

  // 记忆提取：对话关闭时兜底提取（缓冲区还有未提取的内容）
  useEffect(() => {
    if (!showChatInput && memoryBufferRef.current.length > 0) {
      extractAndMergeMemory([...memoryBufferRef.current]).catch(() => {});
      memoryBufferRef.current = [];
    }
  }, [showChatInput]);

  useEffect(() => {
    if (animation !== 'sleeping') {
      setSleepFrames([]);
      return;
    }

    const asset = getCustomAssetForAnimation('sleeping');
    if (!asset) {
      setSleepFrames([]);
      scheduleAnimationReset('sleeping', 1, sleepHoldBaseMsRef.current);
      return;
    }

    let cancelled = false;
    const decode = (dataUrl: string) => {
      if (cancelled) return;
      try {
        const frames = decodeGifFrames(dataUrl);
        if (cancelled) return;
        setSleepFrames(frames);
        if (frames.length === 0) scheduleAnimationReset('sleeping', 1, sleepHoldBaseMsRef.current);
      } catch (error) {
        console.warn('Failed to decode sleeping GIF:', error);
        if (!cancelled) {
          setSleepFrames([]);
          scheduleAnimationReset('sleeping', 1, sleepHoldBaseMsRef.current);
        }
      }
    };

    if (isGifDataUrl(asset)) {
      decode(asset);
    } else {
      // 内置 GIF 为 URL 形式，需先 fetch 转 dataURL 再逐帧解码
      fetch(asset)
        .then(r => r.blob())
        .then(blob => new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        }))
        .then(dataUrl => decode(dataUrl))
        .catch(() => {
          if (!cancelled) {
            setSleepFrames([]);
            scheduleAnimationReset('sleeping', 1, sleepHoldBaseMsRef.current);
          }
        });
    }
    return () => { cancelled = true; };
  }, [animation, getCustomAssetForAnimation, scheduleAnimationReset]);

  useEffect(() => {
    if (animation !== 'sleeping' || !sleepPlayback || sleepFrames.length > 0) return;
    if (!getCustomAssetForAnimation('sleeping')) return;

    clearAnimationTimer();
    animationTimerRef.current = window.setTimeout(() => {
      animationTimerRef.current = null;
      setAnimation('idle');
    }, sleepHoldBaseMsRef.current || DEFAULT_PET_STATE_CONFIGS.sleeping.duration);
  }, [animation, clearAnimationTimer, getCustomAssetForAnimation, setAnimation, sleepFrames.length, sleepPlayback]);

  useEffect(() => {
    if (animation !== 'sleeping' || sleepFrames.length === 0 || !sleepPlayback) return;

    const sessionId = sleepSessionRef.current;
    const enterFrameCount = Math.max(1, Math.min(sleepFrames.length, Math.round(sleepFrames.length * SLEEP_ENTER_FRAME_RATIO)));
    const holdStartIndex = Math.min(enterFrameCount, sleepFrames.length - 1);
    const lastFrameIndex = sleepFrames.length - 1;

    clearAnimationTimer();

    if (sleepPlayback.phase === 'enter') {
      let frameIndex = sleepPlayback.frameIndex;
      const playEnterFrame = () => {
        const delay = sleepFrames[frameIndex]?.delay ?? 80;
        animationTimerRef.current = window.setTimeout(() => {
          if (sleepSessionRef.current !== sessionId) return;
          if (frameIndex < enterFrameCount - 1) {
            frameIndex += 1;
            setSleepPlayback({ phase: 'enter', frameIndex });
            playEnterFrame();
          } else {
            setSleepPlayback({ phase: 'hold', frameIndex: holdStartIndex });
          }
        }, delay);
      };
      playEnterFrame();
      return;
    }

    if (sleepPlayback.phase === 'hold') {
      let frameIndex = sleepPlayback.frameIndex;
      let elapsedMs = 0;
      const holdUntilExitMs = getRandomSleepHoldMs(sleepHoldBaseMsRef.current);

      const playHoldFrame = () => {
        const delay = sleepFrames[frameIndex]?.delay ?? 80;
        animationTimerRef.current = window.setTimeout(() => {
          if (sleepSessionRef.current !== sessionId) return;
          elapsedMs += delay;
          if (elapsedMs >= holdUntilExitMs) {
            setSleepPlayback({ phase: 'exit', frameIndex: enterFrameCount - 1 });
            return;
          }
          frameIndex = frameIndex >= lastFrameIndex ? holdStartIndex : frameIndex + 1;
          setSleepPlayback({ phase: 'hold', frameIndex });
          playHoldFrame();
        }, delay);
      };
      playHoldFrame();
      return;
    }

    let frameIndex = sleepPlayback.frameIndex;
    const playExitFrame = () => {
      const delay = sleepFrames[frameIndex]?.delay ?? 80;
      animationTimerRef.current = window.setTimeout(() => {
        if (sleepSessionRef.current !== sessionId) return;
        if (frameIndex > 0) {
          frameIndex -= 1;
          setSleepPlayback({ phase: 'exit', frameIndex });
          playExitFrame();
        } else {
          setAnimation('idle');
        }
      }, delay);
    };
    playExitFrame();
  }, [animation, clearAnimationTimer, setAnimation, sleepFrames, sleepPlayback?.phase]);

  useEffect(() => {
    const cleanup = window.electronAPI?.onShowPetReminder?.((data) => {
      const configs = petStateConfigs;
      const reminderKey = Object.keys(configs).find(k => configs[k]?.triggerMethod === 'reminder');
      const cfg = reminderKey ? configs[reminderKey] : DEFAULT_PET_STATE_CONFIGS.remind;
      const customDialogues = cfg?.dialogues ? (cfg.dialogues || []).filter((d: string) => d.trim()) : [];
      const customText = customDialogues.length > 0 ? '\n' + customDialogues[Math.floor(Math.random() * customDialogues.length)] : '';
      showMessage(`⏰ ${data.title}\n计划时间：${data.time}${customText}`, 0);
      if (cfg) {
        const anim = configStateToAnimation(reminderKey || 'remind');
        const repeatCount = cfg.duration;
        const cooldownMs = cfg.cooldown;
        startReminderLoop(anim, repeatCount, cooldownMs);
      }
      reminderLockRef.current = { taskDate: data.taskDate, taskId: data.taskId };
    });
    return () => { cleanup?.(); stopReminderLoop(); };
  }, [setAnimation, startReminderLoop, stopReminderLoop]);

  useEffect(() => {
    const cleanup = window.electronAPI?.onPetContextMenuAction((action) => {
      if (action.type === 'close') {
        window.electronAPI?.hidePetContextMenu?.();
        petStorage.savePetSettings({ floatingActive: false });
        window.electronAPI?.broadcastPetSettings({ floatingActive: false });
        window.electronAPI?.togglePetWindow(false);
        return;
      }
      if (action.type === 'state' && action.key) {
        window.electronAPI?.hidePetContextMenu?.();
        syncFacingWithScreenSide();
        const configs = petStateConfigs;
        const cfg = configs[action.key];
        const repeatCount = cfg?.duration || 0;
        const cooldownMs = cfg?.cooldown || 0;
        playAnimation(configStateToAnimation(action.key), repeatCount, cooldownMs);
      }
    });
    return () => { cleanup && cleanup(); };
  }, [playAnimation, syncFacingWithScreenSide]);

  useEffect(() => {
    const welcomeTimer = window.setTimeout(() => showMessage(`嗨！我是${petName()}，双击我可以聊天哦！`), 1000);

    const cleanup = window.electronAPI?.onUpdateTaskData((data) => {
      if (data && data.pet) setPet(data.pet);
      if (data && data.tasks) tasksDataRef.current = data.tasks;
      if (data && data.triggerState) {
        const configs = petStateConfigs;
        const cfg = configs[data.triggerState];
        // 任务率状态：播放前再次校验条件，避免没达到阈值/没完成 N 个也做动作
        if (cfg?.triggerMethod === 'task-complete') {
          const tc = cfg.taskCompletion || {};
          const completionRate = computeTaskCompletionRate(tasksDataRef.current);
          const todayCompletedCount = computeTodayCompletedCount(tasksDataRef.current);
          if ((tc.mode || 'rate') === 'count') {
            const base = taskCompleteTrackRef.current[data.triggerState]?.baseCount ?? 0;
            if (todayCompletedCount - base < Math.max(1, tc.countN || 1)) {
              return;
            }
          } else {
            const todayHasTasks = (tasksDataRef.current || []).some((t: any) => t.date === getLocalISODate());
            const passes = todayHasTasks && (tc.comparison === 'above'
              ? completionRate >= tc.threshold
              : completionRate <= tc.threshold);
            if (!passes) return;
          }
        }
        lastTriggerTimesRef.current[data.triggerState] = Date.now();
        // 任务率 count 模式：主窗口"每完成 N 个"推送即视为一次触发，推进计数起点，
        // 否则轮询池 base 永远为 0，每次轮询都会叠加重复触发，造成"一直做动作"
        if (cfg?.triggerMethod === 'task-complete' && (cfg.taskCompletion?.mode || 'rate') === 'count') {
          taskCompleteTrackRef.current[data.triggerState] = { baseCount: computeTodayCompletedCount(tasksDataRef.current) };
        }
        const customDialogues = (cfg?.dialogues || []).filter((d: string) => d.trim());
        if (customDialogues.length > 0) {
          showMessage(customDialogues[Math.floor(Math.random() * customDialogues.length)]);
        }
        const targetAnimation = configStateToAnimation(data.triggerState);
        const repeatCount = cfg?.duration || 0;
        const cooldownMs = cfg?.cooldown || 0;
        playAnimation(targetAnimation, repeatCount, cooldownMs);
      }
    });
    window.electronAPI?.requestTaskData();

    const speechIntervalMs = speechIntervalState * 1000;

    // ── 状态调度器：只负责"做什么动作"，按触发权重随机切状态动画；不再在此说话 ──
    const dialogueTimer = setInterval(() => {
      if (isDragging.current) return;
      const configs = petStateConfigs;
      const completionRate = computeTaskCompletionRate(tasksDataRef.current);
      const todayCompletedCount = computeTodayCompletedCount(tasksDataRef.current);
      const now = Date.now();

      const pool: string[] = [];
      for (const [key, cfg] of Object.entries(configs)) {
        if (key === 'idle' || key === 'dragged') continue;
        // 自动 与 任务率(达标后) 均按触发权重进入轮询池
        if (cfg.triggerMethod !== 'auto' && cfg.triggerMethod !== 'task-complete') continue;
        const lastTime = lastTriggerTimesRef.current[key] || 0;
        if (cfg.cooldown > 0 && now - lastTime < cfg.cooldown) continue;
        if (cfg.triggerMethod === 'task-complete') {
          // 任务率=已启用任务联动:条件满足才进池(刚达到那次由主窗口即时触发)
          const tc = cfg.taskCompletion;
          if ((tc.mode || 'rate') === 'count') {
            const base = taskCompleteTrackRef.current[key]?.baseCount ?? 0;
            if (todayCompletedCount - base < (tc.countN || 1)) continue;
          } else {
            const passes = tc.comparison === 'above'
              ? completionRate >= tc.threshold
              : completionRate <= tc.threshold;
            if (!passes) continue;
          }
        } else if (cfg.taskCompletion.enabled) {
          const passes = cfg.taskCompletion.comparison === 'above'
            ? completionRate >= cfg.taskCompletion.threshold
            : completionRate <= cfg.taskCompletion.threshold;
          if (!passes) continue;
        }
        for (let i = 0; i < cfg.probability; i++) pool.push(key);
      }

      if (pool.length > 0) {
        const picked = pool[Math.floor(Math.random() * pool.length)];
        const cfg = configs[picked];
        // count 模式抽中视为一次"每完成 N 个"触发,推进计数起点
        if (cfg.triggerMethod === 'task-complete' && (cfg.taskCompletion.mode || 'rate') === 'count') {
          taskCompleteTrackRef.current[picked] = { baseCount: todayCompletedCount };
        }
        lastTriggerTimesRef.current[picked] = now;
        const targetAnimation = configStateToAnimation(picked);
        const repeatCount = cfg?.duration || 0;
        const cooldownMs = cfg?.cooldown || 0;
        playAnimation(targetAnimation, repeatCount, cooldownMs);
      }
    }, speechIntervalMs);

    // ── 发言器：按「主动发言频率」周期说话，说的是"当前状态"的自定义对话文本 ──
    // 待机(idle)等持续时间长的自动状态，也在持续期间按此频率发言，而不是一直说或一直沉默。
    const speechTimer = setInterval(() => {
      if (isDragging.current) return;
      const configs = petStateConfigs;
      const stateKey = animationToCustomAssetKey(animationRef.current);
      const cfg = configs[stateKey] || configs.idle || DEFAULT_PET_STATE_CONFIGS.idle;
      const customDialogues = (cfg?.dialogues || []).filter((d: string) => d.trim());
      if (customDialogues.length > 0) {
        showMessage(customDialogues[Math.floor(Math.random() * customDialogues.length)]);
      } else {
        showMessage(FALLBACK_DIALOGUES[Math.floor(Math.random() * FALLBACK_DIALOGUES.length)]);
      }
    }, speechIntervalMs);

    return () => {
      cleanup && cleanup();
      window.clearTimeout(welcomeTimer);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      clearInterval(dialogueTimer);
      clearInterval(speechTimer);
    };
  }, [playAnimation]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // 还没进入拖拽：只有”真正按下过鼠标”才做阈值判定，避免 hover 即触发拖拽
      if (!isDragging.current) {
        if (!dragPendingRef.current) return;
        // 使用屏幕坐标计算距离，避免窗口移动导致 clientX 跳变
        const dx = e.screenX - dragStartRef.current.x;
        const dy = e.screenY - dragStartRef.current.y;
        if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
        // 越过阈值 → 正式开始拖拽（暂停自动移动、切拖拽动画）
        isDragging.current = true;
        dragLastScreenRef.current = { x: e.screenX, y: e.screenY };
        dragTriggeredStateRef.current = playTriggeredState('drag', { holdUntilManualReset: true });
        document.body.style.cursor = 'move';
        window.electronAPI?.setPetDragState(true);
      }

      const dx = e.screenX - dragLastScreenRef.current.x;
      const dy = e.screenY - dragLastScreenRef.current.y;
      if (dx !== 0 || dy !== 0) {
        dragLastScreenRef.current = { x: e.screenX, y: e.screenY };
        window.electronAPI?.movePetWindow(dx, dy);
        if (dx > 0) {
          dragFacingOverrideRef.current = true;
          setFacingLeft(true);
        } else if (dx < 0) {
          dragFacingOverrideRef.current = false;
          setFacingLeft(false);
        }
        checkEdges();
      }
    };
    const handleMouseDownForMenu = (e: MouseEvent) => {
      if (e.button === 0) window.electronAPI?.hidePetContextMenu?.();
    };
    const handleMouseUp = () => {
      if (isDragging.current) {
        isDragging.current = false;
        if (dragTriggeredStateRef.current) setAnimation('idle');
        document.body.style.cursor = 'default';
        // Resume auto-move after manual drag ends.
        window.electronAPI?.setPetDragState(false);
        // 标记刚拖拽过，吞掉松手后紧随的 onClick，避免拖完又触发互动反应
        justDraggedRef.current = true;
      }
      dragFacingOverrideRef.current = null;
      dragPendingRef.current = false;
      dragStartRef.current = { x: 0, y: 0 };
      dragLastScreenRef.current = { x: 0, y: 0 };
      dragTriggeredStateRef.current = false;
    };
    // 右键宠物浮窗 → 弹出”形象动作”菜单（最底部放关闭按钮），不再用 confirm 直接关闭
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      const configs = petStateConfigs;
      const customStateLabels: Record<string, string> = Object.fromEntries(
        customStatesList.map(s => [s.key, s.label])
      );
      const STATE_LABELS: Record<string, string> = {
        interactive: '互动', happy: '开心', curious: '好奇', eating: '进食',
        bored: '无聊', sleeping: '睡觉', remind: '提醒', idle: '待机', dragged: '拖拽',
        ...customStateLabels,
      };
      const menuKeys = Array.from(new Set([...Object.keys(configs), ...Object.keys(customStateLabels)]));
      const states = menuKeys
        .filter(key => key !== 'idle' && key !== 'dragged' && key !== 'other')
        .map(key => {
          const cfg = configs[key] || DEFAULT_PET_STATE_CONFIGS.idle;
          return {
            key,
            label: STATE_LABELS[key] || key,
            trigger: cfg.triggerMethod === 'click' ? '点击' :
                     cfg.triggerMethod === 'drag' ? '拖拽' :
                     cfg.triggerMethod === 'reminder' ? '提醒' :
                     cfg.triggerMethod === 'task-complete' ? '任务率' : '自动',
            duration: cfg.duration || 0,
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label, 'zh'));
      const petRect = document.querySelector('.pet-avatar-wrap')?.getBoundingClientRect();
      const anchor = petRect
        ? { x: petRect.right + 2, y: petRect.top + petRect.height / 2 }
        : { x: e.clientX, y: e.clientY };
      // 读取当前生效的全局色(白天/黑夜自动取对应值),传给菜单窗口,让背景与气泡框一致
      const cs = getComputedStyle(document.body);
      const menuTheme = {
        cardBg: cs.getPropertyValue('--card-bg').trim() || 'rgba(255,255,255,0.7)',
        borderColor: cs.getPropertyValue('--border-color').trim() || 'rgba(148,163,184,0.54)',
        textColor: cs.getPropertyValue('--text-color').trim() || '#243142',
        hoverBg: cs.getPropertyValue('--hover-bg').trim() || '#e2e8f0',
        divider: cs.getPropertyValue('--divider').trim() || 'rgba(0,0,0,0.08)',
      };
      window.electronAPI?.showPetContextMenu?.(states, anchor, menuTheme);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mousedown', handleMouseDownForMenu);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('contextmenu', handleContextMenu);
    // 初始化朝向：按当前位置计算，不影响 idle 动画
    syncFacingWithScreenSide();
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDownForMenu);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [syncFacingWithScreenSide]);

  // Apply the desktop auto-move config on mount, keep it in sync with the main
  // window (which writes to petStorage), and update the pet's
  // facing direction while it walks automatically.
  useEffect(() => {
    const readConfig = async () => {
      const def = { enabled: false, speed: 3, rangePercent: 100, frequency: 40 };
      let cfg = def;
      try {
        const saved = await petStorage.loadMoveConfig<any>();
        if (saved) cfg = { ...def, ...saved };
      } catch { /* ignore */ }
      // 收集各状态的移动开关及独立参数，供主进程按当前状态决定是否移动及使用对应参数
      const stateMove: Record<string, boolean> = {};
      const stateSpeed: Record<string, number> = {};
      const stateRangePercent: Record<string, number> = {};
      const stateFrequency: Record<string, number> = {};
      for (const [k, v] of Object.entries(petStateConfigs)) {
        const sc = v as any;
        stateMove[k] = !!sc?.moveEnabled;
        stateSpeed[k] = sc?.moveSpeed ?? 3;
        stateRangePercent[k] = sc?.moveRangePercent ?? 100;
        stateFrequency[k] = sc?.moveFrequency ?? 40;
      }
      return { ...cfg, stateMove, stateSpeed, stateRangePercent, stateFrequency };
    };
    const apply = async () => {
      const cfg = await readConfig();
      window.electronAPI?.setPetAutoMove(cfg);
    };
    apply();

    const cleanupState = window.electronAPI?.onPetAutoMoveState?.((data) => {
      if (!data) return;
      if (data.moving && data.dx !== 0) {
        // 移动中按移动方向翻转：向右(dx>0)翻转面向右，向左(dx<0)不翻转；拖拽中由鼠标方向决定，不在此覆盖。
        if (dragFacingOverrideRef.current === null) {
          setFacingLeft(data.dx > 0);
        }
      } else if (!data.moving) {
        // 停止移动时按屏幕位置判断朝向（左半屏翻转、右半屏不翻转）。
        syncFacingWithScreenSide();
      }
    });

    return () => {
      cleanupState && cleanupState();
    };
  }, [syncFacingWithScreenSide, petStateConfigs]);

  // 把当前宠物状态上报给主进程，主进程据此按状态决定是否自动移动
  useEffect(() => {
    window.electronAPI?.setPetState?.(animationToCustomAssetKey(animation));
    syncFacingWithScreenSide();
  }, [animation, syncFacingWithScreenSide]);

  // 主题同步：浮窗是独立窗口，不会走 App.tsx 的主题逻辑，需自行把 dark-mode
  // 应用到 html 与 body（body.dark-mode 作用域的 CSS 依赖它，如发送图标反黑），
  // 通过 IPC 监听主窗切换主题时的变化做实时更新
  useEffect(() => {
    const applyTheme = () => {
      const isDark = themeState === 'dark';
      if (isDark) {
        document.documentElement.classList.add('dark-mode');
        document.body.classList.add('dark-mode');
      } else {
        document.documentElement.classList.remove('dark-mode');
        document.body.classList.remove('dark-mode');
      }
    };
    applyTheme();
  }, [themeState]);

  const checkEdges = async () => {
    if (!window.electronAPI) return;
    const { width: screenW } = await window.electronAPI.getScreenSize();
    const { x, y } = await window.electronAPI.getWindowPos();
    // 使用动态窗口宽度（随宠物大小自适应）而非硬编码 250
    const winW = scaledWidth;
    const threshold = 20;
    if (x <= threshold) {
      setEdgeState('left');
      if (!isDragging.current) setAnimation('peeking');
    }
    else if (x + winW >= screenW - threshold) {
      setEdgeState('right');
      if (!isDragging.current) setAnimation('peeking');
    }
    else if (y <= threshold) {
      setEdgeState('top');
      if (!isDragging.current) setAnimation('peeking');
    }
    else {
      setEdgeState('none');
      if (!isDragging.current) setAnimation('idle');
    }
    // 非拖拽时按屏幕中线判断朝向（左半屏水平翻转）；拖拽中由鼠标移动方向决定，不在此覆盖
    if (!isDragging.current) {
      setFacingLeft(x + winW / 2 < screenW / 2);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    // 记录屏幕坐标（而非 clientX/clientY），因为窗口移动时 clientX 会跳变，
    // 而 screenX 始终以屏幕为参考系，用于计算拖拽距离和定位更可靠
    dragStartRef.current = { x: e.screenX, y: e.screenY };
    dragPendingRef.current = true; // 标记”已按下”，mousemove 才能进入拖拽阈值判定
    // 每次按下重置”刚拖拽过”标记，让本次点击/拖拽重新判定
    justDraggedRef.current = false;
  };

  // 显示宠物气泡。duration > 0 时到点自动隐藏；传 0 则保持显示（需手动关闭）。
  const showMessage = (text: string, duration = 3000) => {
    setBubbleText(text);
    setShowBubble(true);
    if (bubbleTimerRef.current) {
      clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = null;
    }
    if (duration > 0) {
      bubbleTimerRef.current = window.setTimeout(() => {
        setShowBubble(false);
        bubbleTimerRef.current = null;
      }, duration);
    }
  };

  // 让气泡在指定延时后自动隐藏（用于：取消 AI 对话输入栏后，对话 3 秒后消失）
  const hideBubbleAfter = (delay: number) => {
    if (bubbleTimerRef.current) {
      clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = null;
    }
    bubbleTimerRef.current = window.setTimeout(() => {
      bubbleTimerRef.current = null;
      setShowBubble(false);
    }, delay);
  };

  const handleInteraction = () => {
    if (isDragging.current) return;
    // 吞掉“刚拖拽完松手”紧随的那次 onClick，避免拖完又误触发一次互动反应
    if (justDraggedRef.current) { justDraggedRef.current = false; return; }
    // 点击触发也按用户配置的触发方式匹配，不再硬编码 interactive/happy。
    playTriggeredState('click');
  };

  const getCustomAsset = () => getCustomAssetForAnimation(animation);

  const handleAssetLoad = (e: React.SyntheticEvent<HTMLImageElement | HTMLVideoElement>) => {
    const el = e.currentTarget;
    const width = 'naturalWidth' in el ? el.naturalWidth : el.videoWidth;
    const height = 'naturalHeight' in el ? el.naturalHeight : el.videoHeight;
    if (width > 0 && height > 0) {
      setAssetNaturalSize(prev => (prev.width === width && prev.height === height ? prev : { width, height }));
    }
  };

  // 兜底图标：无自定义资产时显示对应状态的矢量 icon（比 emoji 美观）
  const getFallbackIcon = (): string => {
    if (edgeState === 'top') return petLookTopIcon;
    if (edgeState === 'left' || edgeState === 'right') return petViewIcon;
    switch (animation) {
      case 'happy': return petHappyIcon;
      case 'interactive': return petWinkingIcon;
      case 'sleeping': return petSleepingIcon;
      case 'eating': return petInLoveIcon;
      case 'dragged': return petWinkingIcon;
      case 'curious': return petStarFaceIcon;
      default: return petCatIcon;
    }
  };

  const getRenderScalePercent = useCallback(() => {
    const configs = petStateConfigs;
    const stateKey = animationToCustomAssetKey(animation);
    const cfg = configs[stateKey] || configs.idle || DEFAULT_PET_STATE_CONFIGS.idle;
    return Math.max(0, Number(cfg?.renderScalePercent ?? 100) || 0);
  }, [animation]);

  useLayoutEffect(() => {
    if (!showBubble || edgeState !== 'none') {
      setBubbleMeasuredHeight(0);
      return;
    }
    const measuredHeight = bubbleRef.current?.offsetHeight || 0;
    setBubbleMeasuredHeight(prev => (prev === measuredHeight ? prev : measuredHeight));
  }, [showBubble, bubbleText, edgeState]);

  useEffect(() => {
    window.electronAPI?.setPetClickThrough?.(true);
    return () => {
      if (petPointerRestoreTimerRef.current) window.clearTimeout(petPointerRestoreTimerRef.current);
      window.electronAPI?.setPetClickThrough?.(false);
    };
  }, []);

  useEffect(() => {
    if (!showChatInput) {
      setChatBarMeasuredHeight(44);
      return;
    }
    const el = chatBarRef.current;
    if (!el) return;

    const updateChatBarHeight = () => {
      const measured = el.offsetHeight || 44;
      setChatBarMeasuredHeight(prev => (prev === measured ? prev : measured));
    };

    updateChatBarHeight();
    const observer = new ResizeObserver(updateChatBarHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [showChatInput]);

  const enablePetInteraction = () => {
    if (petPointerRestoreTimerRef.current) {
      window.clearTimeout(petPointerRestoreTimerRef.current);
      petPointerRestoreTimerRef.current = null;
    }
    petPointerInsideRef.current = true;
    window.electronAPI?.setPetClickThrough?.(false);
  };

  const disablePetInteractionSoon = () => {
    petPointerInsideRef.current = false;
    if (petPointerRestoreTimerRef.current) window.clearTimeout(petPointerRestoreTimerRef.current);
    petPointerRestoreTimerRef.current = window.setTimeout(() => {
      petPointerRestoreTimerRef.current = null;
      if (!petPointerInsideRef.current && !isDragging.current) {
        window.electronAPI?.setPetClickThrough?.(true);
      }
    }, 80);
  };

  const renderScalePercent = getRenderScalePercent();
  const scale = renderScalePercent / 100;
  // 高度按 120px 基准缩放，宽度按素材真实宽高比推导；这样窗口贴合 GIF 自身比例，不再强行给窄图套大方框。
  const petRenderHeight = Math.max(1, Math.round(120 * scale));
  const petAspectRatio = assetNaturalSize.width > 0 && assetNaturalSize.height > 0
    ? assetNaturalSize.width / assetNaturalSize.height
    : 1;
  const petRenderWidth = Math.max(1, Math.round(petRenderHeight * petAspectRatio));
  const petEmojiSize = Math.max(1, Math.round(84 * scale));

  // ── 窗口自适应宠物大小 ──
  // 按真实渲染宽高计算 BrowserWindow，额外只留必要的阴影/拖拽/输入框空间。
  const petPadX = 28;
  // 宠物本体位置固定：气泡出现时只扩展窗口顶部空间；输入框出现/多行时只扩展窗口底部空间。
  const petPadTop = 8;
  const chatReserveHeight = showChatInput ? chatBarMeasuredHeight + 8 : 0;
  const petPadBottom = 8 + chatReserveHeight;
  const bubbleReserveHeight = showBubble && edgeState === 'none' ? bubbleMeasuredHeight + 8 : 0;
  const scaledWidth = Math.max(150, Math.round(petRenderWidth + petPadX * 2));
  const stageHeight = Math.max(150, Math.round(petRenderHeight + petPadTop + petPadBottom + bubbleReserveHeight));
  const scaledWindowHeight = stageHeight;

  useEffect(() => {
    scaledWidthRef.current = scaledWidth;
    window.electronAPI?.resizePetWindowTo?.(scaledWidth, scaledWindowHeight, bubbleReserveHeight);
    syncFacingWithScreenSide();
  }, [scaledWidth, scaledWindowHeight, bubbleReserveHeight, syncFacingWithScreenSide]);

  return (
    <div
      className={`desktop-pet-container ${edgeState}${facingLeft ? ' facing-left' : ''}`}
      style={{ width: `${scaledWidth}px`, height: `${scaledWindowHeight}px`, flexDirection: 'column', display: 'flex' }}
      onMouseDown={handleMouseDown}
    >

      {/* Pet area — 高度随宠物大小自适应 */}
      <div
        className="pet-stage"
        style={{
          height: `${stageHeight}px`,
          position: 'relative',
          flexShrink: 0,
          ['--pet-render-width' as any]: `${petRenderWidth}px`,
          ['--pet-render-height' as any]: `${petRenderHeight}px`,
          ['--pet-pad-top' as any]: `${petPadTop}px`,
          ['--pet-pad-bottom' as any]: `${petPadBottom}px`,
          ['--bubble-reserve-height' as any]: `${bubbleReserveHeight}px`,
          ['--chat-reserve-height' as any]: `${chatReserveHeight}px`,
        }}
      >
        {/* 内层 div 负责滚动（外层滚动会裁掉尾巴三角）；onMouseDown stopPropagation 防止拖滚动条误触发宠物拖拽 */}
        {showBubble && edgeState === 'none' && (
          <div
            ref={bubbleRef}
            className="speech-bubble"
            onMouseEnter={enablePetInteraction}
            onMouseLeave={disablePetInteractionSoon}
            onMouseDown={e => e.stopPropagation()}
            onClick={() => {
              if (!reminderLockRef.current) return;
              window.electronAPI?.sendWidgetAction?.({
                type: 'open-task-date',
                taskDate: reminderLockRef.current.taskDate,
                taskId: reminderLockRef.current.taskId,
              });
              reminderLockRef.current = null;
              setShowBubble(false);
              stopReminderLoop();
              setAnimationState('idle');
            }}
            style={reminderLockRef.current ? { cursor: 'pointer' } : undefined}
          >
            {reminderLockRef.current && (
              <button
                className="speech-bubble-close"
                onMouseDown={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation();
                  reminderLockRef.current = null;
                  setShowBubble(false);
                  stopReminderLoop();
                  setAnimationState('idle');
                }}
              >×</button>
            )}
            <div className="speech-bubble-content">{bubbleText}</div>
          </div>
        )}

        <div className="pet-main-stack">
          <div className="pet-avatar-wrap">
            <div
              className={`pet-avatar ${animation}`}
              style={{ width: `${petRenderWidth}px`, height: `${petRenderHeight}px` }}
              onMouseEnter={enablePetInteraction}
              onMouseLeave={disablePetInteractionSoon}
              onClick={handleInteraction}
              onDoubleClick={(e) => {
                e.stopPropagation();
                const next = !showChatInput;
                setShowChatInput(next);
                if (next) {
                  // 打开输入栏：取消可能挂着的隐藏定时器，气泡保持显示
                  if (bubbleTimerRef.current) {
                    clearTimeout(bubbleTimerRef.current);
                    bubbleTimerRef.current = null;
                  }
                } else {
                  // 取消输入栏：AI 对话 3 秒后自动消失
                  hideBubbleAfter(3000);
                }
              }}
            >
              {(() => {
                const asset = getCustomAsset();
                if (asset) {
                  if (asset.startsWith('data:video/')) {
                    return <video src={asset} autoPlay loop muted playsInline onLoadedMetadata={handleAssetLoad} style={{ width: `${petRenderWidth}px`, height: `${petRenderHeight}px`, objectFit: 'contain', pointerEvents: 'none', display: 'block' }} />;
                  }
                  if (animation === 'sleeping' && sleepFrames.length > 0 && sleepPlayback) {
                    const frame = sleepFrames[Math.min(sleepPlayback.frameIndex, sleepFrames.length - 1)];
                    return <img src={frame.url} alt={animation} onLoad={handleAssetLoad} style={{ width: `${petRenderWidth}px`, height: `${petRenderHeight}px`, objectFit: 'contain', pointerEvents: 'none', display: 'block' }} />;
                  }
                  return <img key={reminderPlayCount} src={asset} alt={animation} onLoad={handleAssetLoad} style={{ width: `${petRenderWidth}px`, height: `${petRenderHeight}px`, objectFit: 'contain', pointerEvents: 'none', display: 'block' }} />;
                }
                return <div className="pet-sprite-emoji" style={{ color: 'var(--text-color)' }}><SvgIcon src={getFallbackIcon()} size={petEmojiSize} /></div>;
              })()}
            </div>
          </div>

          {/* 输入框：底部浮条，不遮挡宠物；回复通过对话气泡呈现，不显示用户历史消息 */}
          {showChatInput && (
          <div
            ref={chatBarRef}
            className="pet-inline-chat"
            onMouseEnter={enablePetInteraction}
            onMouseLeave={disablePetInteractionSoon}
            onMouseDown={e => e.stopPropagation()}
          >
            <textarea
              ref={chatInputRef}
              value={chatInput}
              rows={1}
              onChange={e => {
                setChatInput(e.target.value);
                // 自动增高：先重置再按内容高度撑开，上限由 CSS max-height 控制
                e.target.style.height = 'auto';
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
              placeholder="和我说点什么..."
              className="pet-inline-chat-input"
            />
            <button
              onClick={sendMessage}
              disabled={isSending || !chatInput.trim()}
              className={`pet-inline-chat-send ${chatInput.trim() && !isSending ? 'enabled' : ''}`}
              aria-label="发送消息"
              title="发送"
            >
              <img src={chatUploadIcon} alt="发送" className="pet-inline-chat-send-icon" />
            </button>
          </div>
          )}
        </div>
      </div>

    </div>
  );
};

export default DesktopPet;
