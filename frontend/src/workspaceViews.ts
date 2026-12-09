export const workspaceViews = {
  editor: "创作台",
  library: "图纸库",
  cloud: "云项目",
  inventory: "我的材料",
  workshop: "制作记录",
  ai: "图片重绘",
  collab: "项目协作",
  inbox: "消息",
  shop: "材料商城",
  admin: "平台管理",
  profile: "个人设置",
  login: "登录",
} as const;

export type WorkspaceView = keyof typeof workspaceViews;
