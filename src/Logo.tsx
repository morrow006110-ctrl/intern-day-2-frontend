/**
 * 品牌标识：一片饱满的叶子落在茶棕色圆环里，环内右侧是一串点线纹理和两枚脚印。
 *
 * 按设计稿提炼，元素只保留到「缩小后仍认得出」的程度：
 * 圆环、主叶（含三道叶脉）、两片小叶、点线、脚印。
 * 颜色写死在组件里，不跟随主题，登录页、侧栏、favicon 共用同一份图形。
 */

type LogoProps = {
  size?: number
  className?: string
}

export default function Logo({ size = 40, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      role="img"
      aria-label="温隅工作台标识"
    >
      <defs>
        <linearGradient id="wenyu-leaf" x1="22" y1="52" x2="43" y2="15" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8ba56b" />
          <stop offset="1" stopColor="#c1cfa4" />
        </linearGradient>
        <linearGradient id="wenyu-leaf-deep" x1="12" y1="40" x2="18" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#728c4f" />
          <stop offset="1" stopColor="#93a874" />
        </linearGradient>
        <linearGradient id="wenyu-leaf-light" x1="15" y1="26" x2="20" y2="11" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8ba46b" />
          <stop offset="1" stopColor="#c5d2ab" />
        </linearGradient>
      </defs>

      {/* 茶棕圆环：叶子压在环上，只留右上和右下两段露出来 */}
      <circle cx="33" cy="32.5" r="21" stroke="#d3a273" strokeWidth="2.1" />
      <circle cx="49.4" cy="16.4" r="2.3" fill="#d3a273" />
      <circle cx="54.6" cy="29" r="2" fill="#d3a273" />

      {/* 两片小叶：深绿在左下（大一些），浅绿在左上（细长） */}
      <path
        d="M13.4 41c-4.3-4.9-3.9-12.2.8-16 4.2 4.5 3.8 12.2-.8 16Z"
        fill="url(#wenyu-leaf-deep)"
      />
      <path
        d="M17.6 25.4c-3.4-4-3-9.7.7-12.4 3.3 3.6 2.9 9.5-.7 12.4Z"
        fill="url(#wenyu-leaf-light)"
      />

      {/* 主叶：叶柄在左下、叶尖在右上，整片叶子收在圆环内侧 */}
      <path d="M23.5 48.6Q46.4 38.8 42 14Q19 24.2 23.5 48.6Z" fill="url(#wenyu-leaf)" />

      {/* 叶脉：一条主脉 + 三道向右上方的分叉 */}
      <g stroke="#f8f5e9" strokeWidth="1.3" strokeLinecap="round" fill="none">
        <path d="M24.4 47 41.4 15.4" />
        <path d="M28.6 40.4 36.6 35.6" opacity="0.95" />
        <path d="M31.4 33.4 39.6 28.4" opacity="0.95" />
        <path d="M34.2 25.6 41.2 21.2" opacity="0.95" />
      </g>

      {/* 环内点线纹理：三行短横，落在叶尖右侧的空隙里 */}
      <g stroke="#dcb083" strokeWidth="1.1" strokeLinecap="round">
        <path d="M44.6 20.4h2.3M48.4 20.4h2" />
        <path d="M44 24.4h2.3M48 24.4h2M51.6 24.4h1.5" />
        <path d="M45.4 28.2h2.1M49.2 28.2h1.5" />
      </g>

      {/* 脚印：两枚，朝右上方走 */}
      <g fill="#d6a473">
        <g transform="rotate(-16 47 34.8)">
          <ellipse cx="47" cy="36" rx="2.1" ry="2.9" />
          <circle cx="45.2" cy="32.1" r="0.8" />
          <circle cx="46.9" cy="31.5" r="0.8" />
          <circle cx="48.5" cy="32.1" r="0.7" />
        </g>
        <g transform="rotate(-12 51.6 42.8)">
          <ellipse cx="51.6" cy="44" rx="1.8" ry="2.5" />
          <circle cx="50" cy="40.6" r="0.72" />
          <circle cx="51.5" cy="40" r="0.72" />
          <circle cx="52.9" cy="40.5" r="0.62" />
        </g>
      </g>
    </svg>
  )
}
