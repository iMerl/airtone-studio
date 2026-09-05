export const EULA_VERSION = "1.0.0";
export const EULA_LOCAL_KEY = "airtone.eula.accepted";

export interface EulaSection {
  id: string;
  title_en: string;
  title_zh: string;
  body: string;
  warning?: boolean;
}

export const EULA_SUBTITLE = "END USER LICENSE AGREEMENT · 最终用户许可协议";

export const EULA_PUBLISHER_LINES = [
  "版权所有 © Melosian Creation",
  "由 IMERL NETWORK LIMITED 分发",
  "单机版 · 本地运行",
];

export const EULA_SECTIONS: EulaSection[] = [
  {
    id: "s1",
    title_en: "§1 ACCEPTANCE OF AGREEMENT",
    title_zh: "§1 接受协议",
    body:
      "通过打开并使用 AirTone Studio（以下简称“本软件”），即表示您已阅读、理解并同意本最终用户许可协议（以下简称“本协议”）的全部条款。若您不同意本协议的任何条款，请立即停止使用本软件、删除您持有的所有副本并卸载本软件。",
  },
  {
    id: "s2",
    title_en: "§2 SOFTWARE NATURE AND ENVIRONMENT",
    title_zh: "§2 软件性质与运行环境",
    body:
      "本软件为“单机本地版”音频处理工作站，所有计算、处理、读取、写入均在本机本地完成。本软件不包含任何云端账号体系；仅在用户主动开启并设置本地 API Key（X-API-KEY）时，对本地 HTTP 端口进行最小权限访问保护。本软件不会主动上传任何处理数据至外部服务器。",
  },
  {
    id: "s3",
    title_en: "§3 LICENSE SCOPE AND OWNERSHIP",
    title_zh: "§3 许可范围与权利归属",
    body:
      "本软件、内置 DSP 算法、参数预设、界面设计、视觉规范的全部版权归 Melosian Creation 所有；分发、打包与对外许可由 IMERL NETWORK LIMITED 负责。本软件附带的 IR 卷积资产来自 CC0 公共领域，不涉及第三方版权。用户仅被授予一份非独占、不可转让、不可再分发的本地使用权；除法律另有明确许可外，用户不得对本软件进行反向工程、反编译、重分发、出租、出借、销售，或用于任何线上 SaaS / 平台化产品。",
  },
  {
    id: "s4",
    title_en: "§4 USER-GENERATED CONTENT",
    title_zh: "§4 用户生成内容责任",
    body:
      "用户上传、处理、导出的全部音频、元数据及任何衍生内容（以下合称“用户内容”）的合法性、完整性、权利归属均由用户自行负责。用户保证其对输入音频及其所衍生内容拥有合法权利或已取得必要授权，且不侵犯任何第三方知识产权、肖像权、隐私权或其他合法权益。对于由用户内容引发的任何索赔、诉讼或损失，Melosian Creation 与 IMERL NETWORK LIMITED 不承担任何责任。",
  },
  {
    id: "s5",
    title_en: "§5 DISCLAIMER OF WARRANTIES",
    title_zh: "§5 免责声明",
    warning: true,
    body:
      "在适用法律允许的最大范围内，本软件按“原样（AS IS）”与“可提供（AS AVAILABLE）”基础提供，不附带任何明示或默示的担保，包括但不限于适销性、特定用途适用性、不侵权、性能稳定、无缺陷、无病毒或输出结果正确性等。您自行判断并承担使用本软件的所有风险。对于因使用或无法使用本软件所导致的任何直接、间接、偶然、特殊、后果性或惩罚性损害（包括但不限于利润损失、业务中断、数据丢失或其他商业损失），Melosian Creation 及 IMERL NETWORK LIMITED 不承担任何责任，无论是否已被告知该等损害发生的可能性。",
  },
  {
    id: "s6",
    title_en: "§6 TERMINATION",
    title_zh: "§6 协议终止",
    body:
      "若用户违反本协议的任何条款，本协议授予的许可将自动终止，用户应立即停止使用本软件并销毁其持有的全部副本。协议终止不影响本协议中按其性质应继续有效的条款（包括但不限于权利归属、免责声明、责任限制、法律适用等）。",
  },
  {
    id: "s7",
    title_en: "§7 AGREEMENT UPDATES",
    title_zh: "§7 协议更新",
    body:
      "本协议内容可根据运营或合规需要随时更新，新版本协议以版本号为标识。协议升级后，您在首次打开新版本时需重新确认并同意新版条款方可继续使用。若用户不同意新版协议，请按上述 §6 终止使用。",
  },
  {
    id: "s8",
    title_en: "§8 GOVERNING LAW",
    title_zh: "§8 适用法律",
    body:
      "本协议的订立、生效、履行、解释及争议解决适用中华人民共和国法律（不包括其冲突法规则）；在分发地法律另有强制要求时，相关条款以分发地法律为准。因本协议引起的或与本协议有关的任何争议，双方应通过友好协商解决；协商不成的，任何一方可向 Melosian Creation 书面指定的管辖机构提起争议解决。",
  },
];

export const EULA_CHECKBOX_LABEL = {
  en: "I have read, understood and fully accept all terms above.",
  zh: "我已仔细阅读并完全理解上述全部条款，同意接受本协议约束。",
};

export const EULA_REQUIRED_READ_NOTICE = {
  en: "Please scroll to the bottom and accept all terms to continue.",
  zh: "请滚动阅读完全部条款，并勾选同意后，方可进入 AirTone Studio。",
};
