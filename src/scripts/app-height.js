/* 视口高度稳定性脚本
 *
 * 为什么需要 JS 测量：
 * iOS 主屏应用（standalone PWA）里 dvh 往往比真实屏幕小一段（底部指示条区域），
 * 纯 CSS 100dvh 会让 html/body 高度不足，页面底部露出系统黑底。
 * 所以这里实测高度写入 --app-height，并持续校正。
 *
 * 取值策略：
 * - 布局高度以 innerHeight 为准；它在 PWA/普通浏览器都代表完整布局视口。
 * - iOS 主屏（竖屏）下 innerHeight 会小于物理屏幕时，用 screen.height 在
 *   「差值合理（<400px）」时兜底撑满，覆盖系统把底部一条画在布局视口之外的场景。
 * - 软键盘弹出会压缩 visualViewport，此时不能缩画布，否则键盘收起后留黑边。
 *
 * iOS 26/27 的主屏冷启动缺陷（WebKit 313800 / 323403）：
 * - 系统交给页面的 web view 会比物理屏幕矮一条状态栏，底部那条不属于页面，
 *   任何 CSS 都画不进去，只能等系统把 web view 拉伸到全屏；
 * - 实测用户手动下拉（文档回顶）之后系统就会完成这次拉伸，
 *   表现为「进入 PWA 后底部一条不铺满，下拉一下才占满」；
 * - 这里在启动阶段用一次同帧内完成的极小滚动复刻该回弹，触发系统重新配置视口，
 *   并在拉伸发生后由 resize / visualViewport 回调把新高度落位。
 *
 * 安装态检测每次现算：
 * - 冷启动解析期 display-mode 媒体查询可能还没切到 standalone，
 *   把结果缓存成常量会让 screen.height 兜底与 ios-standalone 标记整段失效。
 *
 * 写入时机（Firefox 修复）：
 * - 首帧只打 ios-standalone 标记、并写一个纯数值的 --preload-center：
 *   两者都不改尺寸、不读取几何，不会触发样式解析；
 * - 实测高度必须等所有样式表就绪后再写。Firefox 在样式表未载入完成时，
 *   只要脚本做一次几何查询（visualViewport.height）或写入 html 的
 *   inline min-height，就会同步解析样式/布局，控制台报「已在页面完全加载前
 *   强制排版……可能导致无样式内容闪烁」；
 * - 首次落位额外跳过软键盘判断，不读 visualViewport，只取 innerHeight；
 * - CSS 侧已有 100vh / 100dvh 兜底，晚一帧写入不会产生可见跳动，
 *   但能彻底消除解析期的强制排版。
 *
 * 同时负责：
 * - 给 iOS 主屏应用标记 class（顶部状态栏视觉补偿，命中系统色带时归零底部安全区）；
 * - 进入主体后的稳定期内多点补测（主屏视口变化不保证派发 resize）；
 * - 键盘收起后复位被顶起的滚动位置。
 */
(function () { try {
  var root = document.documentElement;
  var nav = window.navigator;
  var ios = /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  var isWco = function () {
    return window.matchMedia('(display-mode: window-controls-overlay)').matches;
  };
  /* 主屏/安装态判定。必须现算，不能在解析期缓存：
   * iOS 冷启动时 display-mode 可能先报 browser，稍后才切到 standalone。 */
  var isStandalone = function () {
    return window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      nav.standalone === true;
  };
  var markStandalone = function () {
    if (!ios || !isStandalone()) return false;
    root.classList.add('ios-standalone');
    /* 加载圈定位锚点：主屏冷启动时 innerHeight 会在启动动画里连续变化，
     * 进度圈若按遮罩高度居中就会上下跳。screen.height 是常量，
     * 首帧写进 CSS 变量后圈固定在屏幕中线，遮罩怎么变都不影响它。 */
    if (window.screen && window.screen.height > 0) {
      root.style.setProperty('--preload-center', window.screen.height / 2 + 'px');
    }
    return true;
  };
  markStandalone();

  var raf = window.requestAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : function (callback) { return window.setTimeout(callback, 16); };

  /* 样式表是否就绪：以 <link rel="stylesheet"> 的 sheet 是否生成判断。
   * 内联 <style> 是解析时就同步生效的，不参与等待。
   * 读取 sheet 不会触发样式解析，可以安全轮询。 */
  var stylesReady = function () {
    var links = document.querySelectorAll('link[rel~="stylesheet"]');
    for (var i = 0; i < links.length; i++) {
      if (!links[i].sheet) return false;
    }
    return true;
  };

  var lastStableHeight = 0;
  var lastViewportHeight = 0;
  // 是否允许把画布撑到物理屏幕高度（见 readLayoutHeight 的说明）
  var allowStretch = true;

  /* iOS 主屏系统色带（WebKit 301994）：系统会把约一条状态栏高度画在布局视口之外，
   * 而 env(safe-area-inset-bottom) 仍在视口内让位，页脚下方就变成双重空白。
   * 竖屏下用「屏幕高度 - 布局视口高度」识别这块色带，命中后由 CSS 归零
   * --safe-bottom，让页脚直接贴到画面底边。 */
  var updateBottomBand = function () {
    if (!ios || !isStandalone() || !window.screen) return;
    var gap = (window.screen.height || 0) - (window.innerHeight || 0);
    root.classList.toggle(
      'ios-bottom-band',
      window.innerWidth < window.innerHeight && gap > 40
    );
  };

  var applyHeight = function (h) {
    updateBottomBand();
    if (h > 0 && Math.abs(h - lastViewportHeight) >= 1) {
      lastViewportHeight = h;
      root.style.setProperty('--viewport-height', h + 'px');
    }

    // WCO 的高度由 CSS 100% 与原生标题栏区域决定，内联像素值会覆盖它。
    if (isWco()) {
      if (lastStableHeight) {
        root.style.removeProperty('--app-height');
        root.style.removeProperty('min-height');
        lastStableHeight = 0;
      }
      return;
    }
    if (h > 0 && Math.abs(h - lastStableHeight) >= 1) {
      lastStableHeight = h;
      var px = h + 'px';
      root.style.setProperty('--app-height', px);
      // 同步写 inline min-height：CSS 层的 dvh 回退在 iOS PWA 偏小，
      // inline 值优先级最高，确保 html 画布铺满真实屏幕，底部不露系统黑底。
      root.style.minHeight = px;
    }
  };

  var readLayoutHeight = function (checkKeyboard) {
    var inner = window.innerHeight || 0;
    var vv = window.visualViewport;
    var vvHeight = checkKeyboard && vv ? vv.height : inner;

    // 软键盘弹出：视觉视口明显缩小，保持上一稳定高度，不缩画布。
    // 首次落位跳过这段：键盘不可能弹着，而读 visualViewport 属于几何查询，
    // 在样式表刚就绪、页面还没 load 的阶段读它，正是 Firefox 报
    // 「已在页面完全加载前强制排版」的触发点之一。
    if (checkKeyboard) {
      var active = document.activeElement;
      var editing = active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
      if (editing && vvHeight > 0 && inner - vvHeight > 140) {
        return lastStableHeight || inner;
      }
      // iOS 主屏没有浏览器工具栏，visualViewport 在旋转结束后通常比 innerHeight
      // 更接近真实可视高度；取较大值避免底部留下系统黑边。
      if (ios && isStandalone() && vvHeight > inner) inner = vvHeight;
    }

    var h = inner;
    /* iOS 主屏下 innerHeight 经常只到「系统色带之上」，并不是物理屏幕底边：
     * 冷启动时启动动画还没结束，或者 iOS 26.1+ 把底部一条画在布局视口之外。
     * 竖屏且差值在安全范围（<400px，横屏与分屏不会命中）时按屏幕高度撑满：
     * 画布宁可多出一点被裁掉，也不能少——少了底部就会露出系统底色，
     * 表现为「进入主体后底部一条空白，手动拉一下才铺满」。
     * 软键盘场景已在上面的分支提前返回，不会把画布撑到键盘下方。
     * allowStretch 关闭后不再撑高：说明系统始终没把 web view 拉到全屏，
     * 多出的那一段画不出来，继续撑只会把页脚顶进系统色带里。 */
    if (allowStretch && ios && isStandalone() && window.screen && window.screen.height > h) {
      if (window.innerWidth < window.innerHeight) {
        var diff = window.screen.height - h;
        if (diff > 0 && diff < 400) h = window.screen.height;
      }
    }
    return h;
  };

  var applyMeasure = function (checkKeyboard) {
    applyHeight(readLayoutHeight(checkKeyboard));
  };

  /* 滚动复位：iOS 主屏冷启动可能把文档停在非 0 的滚动位置，底部就会空出一条。
   * 只在启动 / 恢复时复位，不参与用户滚动。 */
  var resetScrollTop = function () {
    try {
      if (window.scrollY || window.pageYOffset) window.scrollTo(0, 0);
      var scrolling = document.scrollingElement || root;
      if (scrolling && scrolling.scrollTop) scrolling.scrollTop = 0;
      var scroller = document.querySelector('[data-slot="scroll-area"]');
      if (scroller && scroller.scrollTop) scroller.scrollTop = 0;
    } catch (e) { /* 忽略 */ }
  };

  /* iOS 26/27 主屏冷启动缺陷（WebKit 313800 / 323403）：
   * 系统交给页面的 web view 比物理屏幕矮一条状态栏，底部那条不属于页面、
   * 任何 CSS 都画不进去；用户下拉（文档回弹）之后系统才把 web view 拉伸到全屏。
   * 这里在同一帧内制造一次极小滚动并回顶，复刻那次回弹，触发系统重新配置视口。
   * 全程同步完成，只绘制最终的回顶状态，所以不会有可见跳动。最多尝试 3 次。 */
  var nudgeCount = 0;
  var userInteracted = false;
  var nudgeViewport = function () {
    if (!ios || !isStandalone() || isWco()) return;
    // 用户已经开始操作时不再插手：此时平台多半已经完成拉伸，事件回调会接手
    if (userInteracted) return;
    if (nudgeCount >= 3) return;
    if (window.innerWidth >= window.innerHeight) return;
    nudgeCount++;
    var extra = 24;
    var restoreMinHeight = lastStableHeight ? lastStableHeight + 'px' : '';
    try {
      // 临时留出滚动余量：文档不可滚动时 scrollTo 会被直接钳制，什么都不会发生
      root.style.minHeight = (window.innerHeight || 0) + extra + 'px';
      void root.offsetHeight; // 让新的滚动范围生效
      window.scrollTo(0, extra);
      void root.offsetHeight; // 结算这次滚动，确保系统真的收到
    } catch (e) { /* 忽略 */ }
    // 恢复画布高度并回顶：applyHeight 只在数值变化时才写，这里必须显式还原
    root.style.minHeight = restoreMinHeight;
    try { window.scrollTo(0, 0); } catch (e) { /* 忽略 */ }
    applyMeasure(false);
    // 系统重新配置视口是异步的，稍后再补测一次
    window.setTimeout(function () {
      if (!userInteracted) resetScrollTop();
      applyMeasure(true);
    }, 120);
  };

  /* 首屏落位后的采样窗口：
   * iOS 主屏冷启动时视口高度在启动动画结束前还会继续变化，而且不保证派发 resize。
   * 只靠事件会让 --app-height 停在偏小的旧值上，进入主体后底部就留出一条空白，
   * 必须手动拉一下才铺满。这里在启动阶段持续补测，并在几个关键时间点尝试
   * 触发系统拉伸 web view；窗口结束自行停止，没有常驻开销。 */
  var launchStarted = false;
  var startLaunchWindow = function () {
    if (launchStarted) return;
    launchStarted = true;
    [80, 240, 480, 800, 1200, 1600, 2400, 3600, 5200].forEach(function (delay) {
      window.setTimeout(function () {
        if (document.readyState === 'loading' || !stylesReady()) return;
        // 启动窗口结束时系统仍未把 web view 拉到全屏：多出的部分画不出来，
        // 停止撑高，保证页脚留在可绘制区域内。
        if (delay === 5200 && window.screen &&
          window.innerHeight < (window.screen.height || 0) - 24) {
          allowStretch = false;
        }
        applyMeasure(true);
        // 覆盖启动动画、加载页淡出与首屏内容就绪三个时段
        if (delay === 240 || delay === 1200 || delay === 3600) nudgeViewport();
      }, delay);
    });
  };

  // 样式就绪后放到下一帧写入：rAF 在渲染帧开始时执行，此时样式解析会走常规流程，
  // 不会在脚本里同步触发；同时写入的值能赶上这一帧绘制，iOS 主屏首帧也不会闪黑边。
  // 另留定时器兜底——后台标签页里 rAF 会被节流，恢复可见时高度也不会缺位。
  var commitAfterPaint = function () {
    raf(function () {
      if (document.readyState !== 'loading' && stylesReady()) {
        // 解析期可能误判为非安装态，这里重新确认一次
        markStandalone();
        if (!userInteracted) resetScrollTop();
        applyMeasure(false);
        startLaunchWindow();
      }
    });
    window.setTimeout(function () {
      if (document.readyState !== 'loading' && stylesReady()) {
        markStandalone();
        if (!userInteracted) resetScrollTop();
        applyMeasure(false);
        startLaunchWindow();
      }
    }, 300);
  };

  var waitingForStyles = false;
  var deferUntilStylesLoaded = function () {
    if (waitingForStyles) return;
    waitingForStyles = true;
    var attempts = 0;
    var tick = function () {
      if (document.readyState === 'loading' || !stylesReady()) {
        // 最多等 5s：样式表被拦截等异常场景也要保证高度最终落位
        if (++attempts <= 100) {
          window.setTimeout(tick, 50);
          return;
        }
      }
      waitingForStyles = false;
      commitAfterPaint();
    };
    tick();
  };

  var measure = function () {
    // 解析期一律不动样式，交给就绪后的统一落位
    if (document.readyState === 'loading' || !stylesReady()) {
      deferUntilStylesLoaded();
      return;
    }
    applyMeasure(true);
  };

  // 首帧不再同步测量：同步写入会在样式表加载期间强制排版（Firefox FOUC 警告）
  deferUntilStylesLoaded();

  var resizeFrame = 0;
  var resizeTimer = 0;
  var orientationActive = false;
  var orientationToken = 0;
  var orientationTimers = [];
  var candidateHeight = 0;
  var candidateSince = 0;

  var clearOrientationTimers = function () {
    orientationTimers.forEach(window.clearTimeout);
    orientationTimers = [];
  };

  var scheduleMeasure = function () {
    // 旋转过程中尺寸会短暂停留在旧方向，统一交给 orientationchange 的稳定采样。
    if (orientationActive) return;
    if (!resizeFrame) {
      resizeFrame = raf(function () {
        resizeFrame = 0;
        measure();
      });
    }
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(measure, 80);
  };

  var handleOrientationChange = function () {
    var token = ++orientationToken;
    orientationActive = true;
    candidateHeight = 0;
    candidateSince = 0;
    clearOrientationTimers();

    // iOS 在 orientationchange 后可能连续上报旧尺寸、中间尺寸和新尺寸。
    // 只有同一高度持续稳定 60ms 才写入，700ms 后再兜底复核一次。
    [0, 60, 140, 260, 420, 700].forEach(function (delay) {
      orientationTimers.push(window.setTimeout(function () {
        if (token !== orientationToken) return;
        if (delay === 700) {
          applyMeasure(true);
          orientationActive = false;
          return;
        }

        var h = readLayoutHeight(false);
        var now = performance.now();
        if (h !== candidateHeight) {
          candidateHeight = h;
          candidateSince = now;
          return;
        }
        if (now - candidateSince >= 60) applyHeight(h);
      }, delay));
    });
  };

  window.addEventListener('resize', scheduleMeasure, { passive: true });
  window.addEventListener('orientationchange', handleOrientationChange);
  document.addEventListener('fullscreenchange', scheduleMeasure);

  /* iOS 主屏的视口会在下拉手势 / 滚动后重新分配高度，但 WebKit 不保证派发 resize。
   * 用户手动拉一下才发现页面铺满，缺失的正是这次回调；滚动停下后补测一次。
   * capture 是为了接住内部 ScrollArea 的滚动（scroll 不冒泡到 window）。 */
  var scrollTimer = 0;
  window.addEventListener('scroll', function () {
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(measure, 120);
  }, { passive: true, capture: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleMeasure, { passive: true });
  }

  var keyboardTimers = [];
  var scheduleScrollReset = function () {
    keyboardTimers.forEach(window.clearTimeout);
    keyboardTimers = [];
    [120, 400].forEach(function (delay) {
      keyboardTimers.push(window.setTimeout(function () {
        if (window.scrollY) window.scrollTo(0, 0);
        var scroller = document.querySelector('[data-slot="scroll-area"]');
        if (scroller) scroller.scrollTop = 0;
        var dialogBodies = document.querySelectorAll('.site-dialog-body');
        for (var i = 0; i < dialogBodies.length; i++) dialogBodies[i].scrollTop = 0;
      }, delay));
    });
  };

  // 后台恢复后重新测量并复位滚动：锁屏期间视口尺寸可能变化
  var onRestore = function () {
    markStandalone();
    scheduleMeasure();
    scheduleScrollReset();
  };
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') onRestore();
  });
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) onRestore();
  });
  document.addEventListener('focusout', function (event) {
    var tag = event.target && event.target.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;
    scheduleScrollReset();
  }, true);

  /* load 之后再补一轮：冷启动的视口配置经常在资源加载完成后才真正稳定，
   * 此时再触发一次拉伸并测量，避免首屏停在偏短的高度上。 */
  window.addEventListener('load', function () {
    if (!userInteracted) resetScrollTop();
    measure();
    nudgeViewport();
  });

  // 记录用户是否已经开始操作：之后不再复位滚动 / 模拟回弹，避免和历史位置打架
  window.addEventListener('pointerdown', function () {
    userInteracted = true;
  }, { passive: true });
} catch (e) { console.error(e); } })();
