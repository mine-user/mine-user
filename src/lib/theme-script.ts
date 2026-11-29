/**
 * 首屏主题脚本（内联在 <head>，必须在首帧渲染前执行）。
 *
 * 为什么不能放进 React 组件树：
 * React 19 对 <script> 有自己的提升/去重规则，服务端渲染阶段内联脚本会触发
 * “Encountered a script tag while rendering React component” 告警；
 * 旧实现用 next/navigation 的 useServerInsertedHTML 绕开这个问题，
 * 迁移后这个 API 已不存在，改为直接把脚本写进静态 HTML —— 更直接也更可控。
 *
 * 这段脚本是纯原生 JS（不依赖任何模块），因此与 src/lib/theme.ts 是两份实现，
 * 但语义保持一致：dark-mode 类 + dark 属性 + localStorage 记忆。
 */

export const themeInitScript = `(function(){try{var r=document.documentElement;var d=localStorage.getItem("theme")==="dark";r.classList.toggle("dark-mode",d);if(d){r.setAttribute("dark","");}else{r.removeAttribute("dark");}var s=function(){var v=getComputedStyle(r).getPropertyValue("--theme-color").trim();if(!v)return;var l=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<l.length;i++){l[i].setAttribute("content",v);}};s();if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",s);}else{requestAnimationFrame(s);}}catch(e){}})();`;
