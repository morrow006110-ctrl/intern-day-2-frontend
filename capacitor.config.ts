import type { CapacitorConfig } from '@capacitor/cli';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// 本机联调标记：.env.android.local 已被 .gitignore 忽略，只在做过真机联调的机器上存在。
// 只有它存在时才放行 WebView 的混合内容（https 页面请求 http 后端）；
// 正式构建没有这个文件，配置里就彻底没有这个开关。
const localAndroidDev = existsSync(join(process.cwd(), '.env.android.local'));

const config: CapacitorConfig = {
  appId: 'com.wenyu.ledger',
  appName: '温隅工作台',
  webDir: 'dist',
  ...(localAndroidDev
    ? {
        android: {
          allowMixedContent: true,
        },
      }
    : {}),
};

export default config;
