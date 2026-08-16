/**
 * 宠物配置持久化存储
 * 将原本存储在 localStorage 的宠物配置迁移到文件系统，防止数据丢失
 */
import { storage } from './storage';

const STORAGE_KEYS = {
  STATE_CONFIGS: 'pet_state_configs',
  CUSTOM_STATES: 'pet_custom_states',
  MOVE_CONFIG: 'pet_move_config',
  KNOWLEDGE_NODES: 'pet_knowledge_nodes',
  PET_SETTINGS: 'pet_settings', // 统一的宠物设置
  APP_SETTINGS: 'app_settings', // 应用全局设置
} as const;

// 宠物设置接口
export interface PetSettings {
  petName: string;
  personalityStyle: string;
  speechInterval: number;
  memoryCount: number;
  apiKey: string;
  apiUrl: string;
  model: string;
  prompt: string;
  temperature: string;
  maxTokens: string;
  topP: string;
  presencePenalty: string;
  frequencyPenalty: string;
  reminderEnabled: boolean;
  floatingActive: boolean;
}

// 应用设置接口
export interface AppSettings {
  theme: 'light' | 'dark';
  focusHistory: any[];
  floatWinOpacity: number;
}

// 默认宠物设置
export const DEFAULT_PET_SETTINGS: PetSettings = {
  petName: '墨团',
  personalityStyle: '活泼可爱',
  speechInterval: 600,
  memoryCount: 10,
  apiKey: '',
  apiUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  prompt: '你是一只小黑猫，说话喜欢带\'喵\'字，喜欢鼓励主人努力完成计划！',
  temperature: '0.7',
  maxTokens: '500',
  topP: '1',
  presencePenalty: '0',
  frequencyPenalty: '0',
  reminderEnabled: true,
  floatingActive: false,
};

// 默认应用设置
export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'light',
  focusHistory: [],
  floatWinOpacity: 1,
};

// 自定义宠物图片使用动态 key：custom_pet_${stateKey}

/**
 * 读取宠物状态配置
 */
export async function loadPetStateConfigs<T>(): Promise<T | null> {
  return storage.read<T>(STORAGE_KEYS.STATE_CONFIGS);
}

/**
 * 保存宠物状态配置
 */
export async function savePetStateConfigs<T>(data: T): Promise<void> {
  return storage.write(STORAGE_KEYS.STATE_CONFIGS, data);
}

/**
 * 读取自定义状态列表
 */
export async function loadCustomStates<T>(): Promise<T | null> {
  return storage.read<T>(STORAGE_KEYS.CUSTOM_STATES);
}

/**
 * 保存自定义状态列表
 */
export async function saveCustomStates<T>(data: T): Promise<void> {
  return storage.write(STORAGE_KEYS.CUSTOM_STATES, data);
}

/**
 * 读取移动配置
 */
export async function loadMoveConfig<T>(): Promise<T | null> {
  return storage.read<T>(STORAGE_KEYS.MOVE_CONFIG);
}

/**
 * 保存移动配置
 */
export async function saveMoveConfig<T>(data: T): Promise<void> {
  return storage.write(STORAGE_KEYS.MOVE_CONFIG, data);
}

/**
 * 读取 AI 记忆知识图谱节点
 */
export async function loadKnowledgeNodes<T>(): Promise<T | null> {
  return storage.read<T>(STORAGE_KEYS.KNOWLEDGE_NODES);
}

/**
 * 保存 AI 记忆知识图谱节点
 */
export async function saveKnowledgeNodes<T>(data: T): Promise<void> {
  return storage.write(STORAGE_KEYS.KNOWLEDGE_NODES, data);
}

/**
 * 读取自定义宠物图片
 */
export async function loadCustomPetImage(stateKey: string): Promise<string | null> {
  return storage.read<string>(`custom_pet_${stateKey}`);
}

/**
 * 保存自定义宠物图片
 */
export async function saveCustomPetImage(stateKey: string, base64Data: string): Promise<void> {
  return storage.write(`custom_pet_${stateKey}`, base64Data);
}

/**
 * 删除自定义宠物图片
 */
export async function deleteCustomPetImage(stateKey: string): Promise<void> {
  // 写入空字符串作为删除标记
  return storage.write(`custom_pet_${stateKey}`, '');
}

/**
 * 批量读取所有自定义宠物图片
 */
export async function loadAllCustomPetImages(stateKeys: string[]): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  await Promise.all(
    stateKeys.map(async (key) => {
      const img = await loadCustomPetImage(key);
      if (img) {
        result[key] = img;
      }
    })
  );
  return result;
}

/**
 * 读取宠物设置
 */
export async function loadPetSettings(): Promise<PetSettings> {
  const saved = await storage.read<Partial<PetSettings>>(STORAGE_KEYS.PET_SETTINGS);
  return { ...DEFAULT_PET_SETTINGS, ...saved };
}

/**
 * 保存宠物设置
 */
export async function savePetSettings(data: Partial<PetSettings>): Promise<void> {
  // 读取现有设置，合并新值
  const current = await storage.read<Partial<PetSettings>>(STORAGE_KEYS.PET_SETTINGS);
  const merged = { ...DEFAULT_PET_SETTINGS, ...current, ...data };
  return storage.write(STORAGE_KEYS.PET_SETTINGS, merged);
}

/**
 * 读取应用设置
 */
export async function loadAppSettings(): Promise<AppSettings> {
  const saved = await storage.read<Partial<AppSettings>>(STORAGE_KEYS.APP_SETTINGS);
  return { ...DEFAULT_APP_SETTINGS, ...saved };
}

/**
 * 保存应用设置
 */
export async function saveAppSettings(data: Partial<AppSettings>): Promise<void> {
  const current = await storage.read<Partial<AppSettings>>(STORAGE_KEYS.APP_SETTINGS);
  const merged = { ...DEFAULT_APP_SETTINGS, ...current, ...data };
  return storage.write(STORAGE_KEYS.APP_SETTINGS, merged);
}
