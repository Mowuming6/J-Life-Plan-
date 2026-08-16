/**
 * 🤖 AI 捏宠生成提示词高订配置文件
 *
 * 用户在这里自定义上传的参考描述将与以下状态机的动作模版融合成最终 prompt 发送给生图 API。
 * 你可以直接在下方各状态的 `promptTemplate` 中，修改系统默认的 AI 生成行为。
 */
export interface PetActionPrompt {
  id: string;
  name: string;
  description: string;
  // 最终发送给大模型的组合模板，{style} 代表用户填写的绘画风格（如：吉卜 Q 版画风），{desc} 代表用户填写的宠物形象（如：一只长耳粉色小粉兔）
  promptTemplate: string;
}

export const AI_PET_ACTIONS: PetActionPrompt[] = [
  {
    id: 'idle',
    name: '日常呼吸/待机',
    description: '宠物站立或坐着，保持呼吸待机状态。',
    promptTemplate: 'A cute chibi {desc}, idle breathing pose, looking forward, highly detailed, {style}, isolated on pure solid white background, game sprite'
  },
  {
    id: 'happy',
    name: '计划打卡成功/开心',
    description: '当用户成功完成计划时播放。宠物高举双手，开心庆祝。',
    promptTemplate: 'A cute chibi {desc}, extremely happy celebrating, jumping with joy, raising hands, sparkles, highly detailed, {style}, isolated on pure solid white background, game sprite'
  },
  {
    id: 'sleeping',
    name: '空闲/睡觉',
    description: '当用户长时间无操作时播放。宠物蜷缩睡觉，冒着 Zzz 气泡。',
    promptTemplate: 'A cute chibi {desc}, sleeping peacefully, curled up, zzz bubbles, highly detailed, {style}, isolated on pure solid white background, game sprite'
  },
  {
    id: 'eating',
    name: '吃零食',
    description: '宠物大口咀嚼着好吃的零食。',
    promptTemplate: 'A cute chibi {desc}, happily eating sweet cake and berries, crumbs, highly detailed, {style}, isolated on pure solid white background, game sprite'
  },
  {
    id: 'dragged',
    name: '被鼠标拖拽挣扎',
    description: '当用户用鼠标在屏幕上拖拽宠物时播放。宠物四脚腾空，表现出慌乱挣扎。',
    promptTemplate: 'A cute chibi {desc}, dangling in the air, flustered and struggling, legs waving, funny expression, highly detailed, {style}, isolated on pure solid white background, game sprite'
  },
  {
    id: 'curious',
    name: '充满好奇',
    description: '当用户滑过宠物时播放。宠物凑近屏幕，瞪大双眼。',
    promptTemplate: 'A cute chibi {desc}, curious expression, looking very close into the camera, big eyes, highly detailed, {style}, isolated on pure solid white background, game sprite'
  },
  {
    id: 'peeking',
    name: '屏幕贴边窥视',
    description: '当宠物贴在屏幕最左/最右/最上方边缘时展示。只露出半个小脑袋。',
    promptTemplate: 'A cute chibi {desc}, peeking from the side of the frame, only half head visible, curious cute eyes, highly detailed, {style}, isolated on pure solid white background, game sprite'
  }
];
