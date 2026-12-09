(() => {
  const copy = {
    en: {
      "app.name": "Pixel Pets",
      "app.tagline": "Cozy little buddy every day 🐾",
      "manager.companion": "Current pet and widget controls",
      "manager.open.title": "Show floating pet",
      "manager.open": "Summon pet ✨",
      "manager.empty.name": "Waiting for a new buddy 🌱",
      "manager.empty.status": "🌱 No pet chosen yet",
      "manager.active.status": "🐾 Keeping you company",
      "manager.empty.sub": "Browse the garden catalog to meet a tiny friend ✨",
      "manager.pick.active":
        "Pick a pet in My Pets and invite it to keep you company 🐾",
      "manager.active.sub":
        "Created by {author} · Let's have a happy productive day together ✨",
      "manager.active.sub.default":
        "Let's have a happy productive day together ✨",
      "manager.scale": "Pet size 📏",
      "manager.scale.small": "Tiny 0.75×",
      "manager.scale.large": "Big 1.25×",
      "manager.summary.settings": "Pet note & summary settings 📝",
      "manager.summary.enabled": "Write cute progress & finish notes",
      "manager.summary.model": "Summary model",
      "manager.summary.thinking": "Thinking effort",
      "manager.summary.note":
        "A short public excerpt from this turn is sent to the selected model. This may use your quota.",
      "manager.library.aria": "Pet catalog",
      "manager.tabs.aria": "Catalog views",
      "manager.market": "Garden catalog ✨",
      "manager.library": "My buddies 🐾",
      "manager.search.aria": "Search by name, author, or ID",
      "manager.search.placeholder": "Find a cute buddy you love… 🔍",
      "manager.refresh.title": "Refresh catalog",
      "manager.list.market": "Meet new friends 🌸",
      "manager.list.library": "My cozy buddies 🐾",
      "manager.pets.aria": "Pet list",
      "manager.pages.aria": "Catalog pages",
      "manager.previous": "‹ Previous",
      "manager.next": "Next ›",
      "manager.footer.local": "Stored safely on this device 🏡",
      "manager.footer.source": "Catalog by codex-pets.net",
      "manager.detail.aria": "Pet details",
      "manager.detail.close": "Close details",
      "manager.preview.idle": "Idle preview ✨",
      "manager.author": "Author",
      "manager.license": "License",
      "manager.license.reading": "Loading…",
      "manager.source": "Source",
      "manager.source.open": "Open source ↗",
      "manager.active.indicator": "✓ Happily keeping you company 🐾",
      "manager.import.pick": "Pick a pet to preview",
      "manager.import": "Adopt to My Buddies ✨",
      "manager.import.downloading": "Bringing home… 🐾",
      "manager.select": "Invite to desktop 🐾",
      "manager.remove": "Say goodbye (remove locally)",
      "manager.remove.cancel": "Keep buddy",
      "manager.remove.yes": "Confirm remove",
      "manager.detail.footnote":
        "Assets stay on this device only. Pet packages never execute code.",
      "manager.network.error":
        "Oops, couldn't reach the pet garden right now >_< Check PI-Desktop's network or proxy. Your local pets are still safe here 🐾",
      "manager.host.required": "Open this plugin inside PI-Desktop 🐾",
      "manager.pill.empty": "🌱 Waiting for a buddy",
      "manager.name.empty": "Waiting for a new buddy 🌱",
      "manager.pick.pet":
        "Pick a pet in My Buddies and invite it to your desktop 🐾",
      "manager.catalog.visit":
        "Browse the catalog to meet a tiny pixel friend ✨",
      "manager.pill.active": "🐾 Keeping you company",
      "manager.count.match": "{count} matches",
      "manager.count.page": "{count} on this page",
      "manager.count.total": "{count} buddies",
      "manager.count.cached": "Showing cached garden",
      "manager.count.failed": "Connection paused",
      "manager.loading.catalog": "Walking through the pet garden… 🌸",
      "manager.connection.failed":
        "Couldn't connect to the community garden right now >_< Local buddies are unaffected!",
      "manager.retry": "Try again 🔄",
      "manager.library.no.match": "No matching buddy found in My Buddies 🐾",
      "manager.library.empty":
        "No buddies adopted yet~ Go pick a cute one from the garden! ✨",
      "manager.no.match": "No matching pets found~ 🔍",
      "manager.current": "✓ With you 🐾",
      "manager.detail.default":
        "Community pixel pet art. Adopted pets stay safely on this device only.",
      "manager.author.missing": "Not provided",
      "manager.license.local": "Not listed (local use only)",
      "manager.version": "V{version} sprite",
      "manager.category.local": "My buddies 🐾",
      "manager.license.warning":
        "The site provides no individual pet license or upstream checksum. Downloads are stored on this device only.",
      "manager.scale.error": "Could not save pet size: {error}",
      "manager.library.error": "Could not read your local pet list.",
      "manager.catalog.error": "The community garden is temporarily unreachable.",
      "manager.read.local": "Waking up your buddy… 🐾",
      "manager.preview.loading": "Checking and loading preview… ✨",
      "manager.preview.ready": "Ta-da! Preview ready ✨",
      "manager.preview.unavailable": "Preview unavailable right now.",
      "manager.preview.download":
        "Preview unavailable, but you can still adopt this buddy 🐾",
      "manager.preview.error": "Could not load preview.",
      "manager.widget.error": "Could not summon the floating pet.",
      "manager.downloaded": "Yay! Adopted “{name}” home 🎉🐾",
      "manager.download.error": "Download failed >_<",
      "manager.pet.selected": "Yay! Your new buddy is on desktop now ✨",
      "manager.pet.select.error": "Could not switch current pet.",
      "manager.remove.confirm": "Really say goodbye to “{name}”? 🥺",
      "manager.removed": "Said goodbye softly. Removed from this device 🐾",
      "manager.remove.error": "Could not remove this pet.",
      "manager.model.permission":
        "Cannot load models. Check plugin permissions in PI-Desktop.",
      "manager.summary.error": "Could not load summary settings.",
      "manager.summary.save.error":
        "Could not save summary settings. Reopen the sidebar and try again.",
      "thinking.off": "Off",
      "thinking.minimal": "Minimal",
      "thinking.low": "Low",
      "thinking.medium": "Medium",
      "thinking.high": "High",
      "thinking.xhigh": "Extra high",
      "thinking.max": "Maximum",
      "thinking.auto": "Automatic",
      "thinking.none": "Automatic (unspecified)",
      "thinking.noModel": "No available models",
      "widget.aria": "Pixel pet widget",
      "widget.activity.aria": "Tasks and messages",
      "widget.title": "Pet Notebook",
      "widget.nav.back": "List",
      "widget.nav.backAria": "Back to task list",
      "widget.nav.aria": "Switch conversation",
      "widget.settings.toggle": "Customize panel and cute fonts",
      "widget.settings.title": "Dress Up ✨",
      "widget.close": "Close task panel",
      "widget.settings.heading": "Make it cute & comfy ✨",
      "widget.width": "Panel width · px",
      "widget.height": "Panel height · px",
      "widget.maxTasks": "Conversations shown",
      "widget.fontSize": "Text size",
      "widget.font.size": "Text size",
      "widget.font.family": "Font",
      "widget.font.pixel": "Pixel cute (Fusion Pixel)",
      "widget.font.cute": "KuaiLe cute (Rounded)",
      "widget.font.hand": "Marker hand (LXGW)",
      "widget.font.rounded": "KuaiLe cute (Rounded)",
      "widget.font.sans": "Sans serif",
      "widget.font.system": "System font",
      "widget.font.preview": "🐾 Tiny pet, cozy chats · 123 ✨",
      "widget.bubble.scope": "Bubble live updates",
      "widget.bubble.scope.quiet": "Quiet · results & alerts only",
      "widget.bubble.scope.summary": "Gentle · pet progress notes (Recommended)",
      "widget.bubble.scope.milestones": "Balanced · key progress",
      "widget.bubble.scope.all": "Full live · every step & tool",
      "widget.bubble.size": "Bubble size",
      "widget.bubble.size.1": "Tiny",
      "widget.bubble.size.2": "Small",
      "widget.bubble.size.3": "Medium",
      "widget.bubble.size.4": "Large",
      "widget.bubble.size.5": "Extra large",
      "widget.bubble.size.small": "Smaller",
      "widget.bubble.size.large": "Larger",
      "widget.settings.help":
        "Bubbles stay hidden while the panel is open and never affect the live task list.",
      "widget.reset": "Restore defaults",
      "widget.save": "Save ✨",
      "widget.hidePet": "Tuck floating pet away 🌙",
      "widget.hidePet.confirm": "Click once more to tuck pet away 🥺",
      "widget.hideSession": "Hide",
      "widget.hideSession.title":
        "Hide this conversation from the pet panel (restore anytime in Aa)",
      "widget.hidden.title": "Hidden conversations ({count})",
      "widget.hidden.restore": "Restore",
      "widget.hidden.restoreAll": "Restore all",
      "widget.hidden.done.title": "Tucked away 🐾",
      "widget.hidden.done.text":
        "Hidden from your pet notebook. You can restore it anytime in Aa settings ✨",
      "widget.hidden.error": "Oops, couldn't update hidden list >_<",
      "widget.md.copy": "Copy",
      "widget.md.copied": "Copied ✓",
      "widget.tasks.aria": "Session tasks",
      "widget.task.hint": "Choose a session to continue chatting",
      "widget.chat.placeholder": "Chat with this session… ✨",
      "widget.chat.busyPlaceholder":
        "Busy working right now, one moment 🐾",
      "widget.send": "Send ↗",
      "widget.bubble.aria": "Pet messages",
      "widget.bubble.idle": "Right here with you 🐾",
      "widget.bubble.content": "Message content",
      "widget.bubble.expand": "Expand",
      "widget.bubble.collapse": "Collapse",
      "widget.bubble.previous": "Previous message",
      "widget.bubble.next": "Next message",
      "widget.bubble.dismiss": "Got it 🐾",
      "widget.hide": "Hide floating pet",
      "widget.pet.aria":
        "Pixel pet. Right-click or press Enter to open tasks",
      "widget.pet.title": "Left-drag to move · Right-click for notebook 🐾",
      "widget.count.incomplete": "Status partial",
      "widget.count.running": "{count} busy 💪",
      "widget.count.running.bubble": "{count} busy",
      "widget.count.shown": "Latest {count}",
      "widget.state.waiting": "Needs you 🥺",
      "widget.state.blocked": "Blocked · needs you 🥺",
      "widget.state.error": "Oops! Error 💦",
      "widget.state.completed": "All done ✨",
      "widget.state.done": "Just finished 🎉",
      "widget.state.summarizing": "Writing note… 📝",
      "widget.state.summaryError": "Just finished 🎉",
      "widget.state.working": "Working hard 💪",
      "widget.state.idle": "Chilling",
      "widget.state.unknown": "Unknown",
      "widget.task.working":
        "Working hard right now (ง •̀_•́)ง I'll nudge you as soon as there's news ✨",
      "widget.task.waiting":
        "Hey! Stuck here waiting for your okay 🥺 Hop back to the session to continue~",
      "widget.waiting.plan":
        "Plan is ready and waiting for your approval to continue 🥺✨",
      "widget.waiting.permission":
        "Needs your tool permission approval before continuing 🥺",
      "widget.waiting.ask":
        "Has a quick question for you 🥺 Hop back to the session to reply~",
      "widget.waiting.askQuestion":
        "Waiting for your pick 🥺 “{question}”",
      "widget.ask.aria": "Pending question",
      "widget.ask.badge": "Waiting for your choice 🥺",
      "widget.ask.count": "{count} questions",
      "widget.ask.multi": "Multi-select",
      "widget.ask.single": "Single choice",
      "widget.ask.otherPlaceholder": "Or type another answer… ✨",
      "widget.ask.submit": "Submit choice ✨",
      "widget.ask.submitting": "Sending… 🐾",
      "widget.ask.skip": "Skip",
      "widget.ask.answered": "Choice sent! ✨ Continuing now 🐾",
      "widget.ask.skipped": "Skipped this prompt 🐾",
      "widget.ask.denied":
        "Submission not approved — allow it in PI-Desktop's popup (can remember for this session) 🐾",
      "widget.ask.expired":
        "This question was already resolved in the session 🐾",
      "widget.ask.error":
        "Couldn't submit your choice >_< Try again or reply in the session",
      "widget.phase.waitingModel": "Thinking through the next step… ✨",
      "widget.phase.waitingSubagents":
        "Waiting for helper subagents to report back 🐾",
      "widget.phase.compacting": "Tidying up conversation context… 📝",
      "widget.phase.retrying":
        "Hit a tiny network bump, retrying automatically 🔄",
      "widget.phase.recovering": "Resuming right where we left off ✨",
      "widget.tool.done": "Just ran “{tool}”, keeping going 🐾",
      "widget.tool.error": "“{tool}” hit a small snag, checking it out 🔍",
      "widget.task.summarizing":
        "All done! Writing a tiny summary note for you… 📝✨",
      "widget.task.completed":
        "Ding-dong~ This task is all done! Come take a peek 🎉🐾",
      "widget.task.error":
        "Uh-oh, bumped into a little snag >_< Check the original session for details 💦",
      "widget.task.summaryError":
        "All done~ Couldn't write a summary note, tap to read the chat directly 🐾",
      "widget.connection.title": "Lost touch with PI-Desktop 💦",
      "widget.connection.text":
        "Check plugin permissions and connection in PI-Desktop. I'll bounce right back once reconnected 🐾",
      "widget.count.stale": "Refreshing…",
      "widget.empty.tasks": "Quiet & cozy here~ (｡･ω･｡)",
      "widget.empty.sessions": "Can't peek at sessions yet 🥺",
      "widget.empty.start":
        "Start a chat in PI-Desktop and I'll happily keep watch for you ✨",
      "widget.empty.permission":
        "Check plugin permissions in PI-Desktop so I can watch your tasks 🐾",
      "widget.chat.target": "Send to {title}",
      "widget.dismiss.task": "Mark “{title}” as seen",
      "widget.sprite.error.title": "Oops, pet costume didn't load 💦",
      "widget.sprite.error.text":
        "Pixel kitty will keep you company while I try again 🐾",
      "widget.close.error.title": "Couldn't tuck pet away >_<",
      "widget.close.error.text": "Please try again in a moment 🐾",
      "widget.dismiss.error.title": "Couldn't clear that notice >_<",
      "widget.dismiss.error.text": "Please try again in a moment 🐾",
      "widget.session.selected": "Selected session",
      "widget.send.progress": "Delivering your note… ✉️",
      "widget.send.done": "Note delivered! ✨",
      "widget.send.busy":
        "Still busy over there~ Kept your draft safe for you 🐾",
      "widget.send.unknown":
        "Not sure if it arrived >_< Check the original session before retrying 💦",
      "widget.settings.done.title": "Sparkling new look saved! ✨",
      "widget.settings.done.text":
        "{width} × {height} px · {fontSize} px · {maxTasks} chats 🐾",
      "widget.settings.error.title": "Oops, settings didn't save >_<",
      "widget.settings.error.text":
        "Tap Save again~ Closing settings restores your previous look.",
      "widget.settings.size.title": "That size won't quite fit >_<",
      "widget.settings.size.text":
        "Enter a whole width (280–1200) and height (240–1000) 🐾",
      "widget.settings.load.title": "Using default look for now 🐾",
      "widget.settings.load.text":
        "Couldn't read saved preferences. You can customize anytime in Aa ✨",
      "widget.bridge.title": "Open Pixel Pet in PI-Desktop 🐾",
      "widget.bridge.text": "Task status and settings need PI-Desktop.",
      "widget.summary.model.error":
        "The selected summary model or thinking effort is unavailable.",
      "widget.resize": "Drag to resize; arrow keys adjust size",
      "widget.bubble.close": "Close message",
      "widget.viewTask": "Open chat 👀",
      "widget.viewSummary": "Read more ✨",
      "widget.moreTasks": "{count} busy ›",
      "widget.steps": "Live steps 🐾",
      "widget.continue": "Continue chatting",
      "widget.openSession": "Open session ↗",
      "widget.openError": "Couldn't open that session >_<",
      "widget.observedMinutes": "watched {count}m",
      "widget.justStarted": "just started",
      "widget.progressNote":
        "Summarized from the latest public update~ New steps may take a tiny moment 🐾",
      "widget.history.heading": "Recent chat · {count} turns 💬",
      "widget.history.loading": "Flipping through recent notes… 📖✨",
      "widget.history.empty": "No public messages in this chat yet~ 🐾",
      "widget.history.permission":
        "Can't read messages yet 🥺 Check plugin permissions in PI-Desktop.",
      "widget.history.error": "Oops, couldn't load recent chat >_<",
      "widget.history.role.user": "🧑 You",
      "widget.history.role.assistant": "🐾 Assistant",
      "widget.history.streaming": "typing… ✨",
      "widget.history.more": "Show full ▾",
      "widget.history.less": "Collapse ▴",
      "widget.summary.label": "✿ Pet's summary note",
      "widget.time.now": "Just now",
      "widget.time.minutes": "{count}m ago",
      "widget.time.hours": "{count}h ago",
      "widget.time.days": "{count}d ago",
    },
    "zh-CN": {
      "app.name": "像素宠物",
      "app.tagline": "软萌一只，陪你开心干活 🐾",
      "manager.companion": "当前宠物与悬浮窗控制",
      "manager.open.title": "唤起悬浮宠物",
      "manager.open": "唤起宠物 ✨",
      "manager.empty.name": "等一位小伙伴 🌱",
      "manager.empty.status": "🌱 还没有挑选小伙伴",
      "manager.active.status": "🐾 正在乖乖陪伴你",
      "manager.empty.sub": "去下面的小花园图鉴里，遇见你的小伙伴吧 ✨",
      "manager.pick.active": "在「我的小伙伴」中点选一只，邀它来桌面陪你吧 🐾",
      "manager.active.sub":
        "由 {author} 创作 · 今天也要元气满满一起开工呀 ✨",
      "manager.active.sub.default": "今天也要元气满满一起开工呀 ✨",
      "manager.scale": "宠物大小 📏",
      "manager.scale.small": "迷你 0.75×",
      "manager.scale.large": "大只 1.25×",
      "manager.summary.settings": "宠物小纸条摘要设置 📝",
      "manager.summary.enabled": "用可爱语气整理进度与完成小纸条",
      "manager.summary.model": "摘要模型",
      "manager.summary.thinking": "思考强度",
      "manager.summary.note":
        "开启后会将本轮部分公开文本发给所选模型，可能消耗额度。",
      "manager.library.aria": "宠物图鉴",
      "manager.tabs.aria": "视图切换",
      "manager.market": "社区花园 ✨",
      "manager.library": "我的小伙伴 🐾",
      "manager.search.aria": "搜索名称、作者或 ID",
      "manager.search.placeholder": "找一只心动的小可爱… 🔍",
      "manager.refresh.title": "刷新列表",
      "manager.list.market": "遇见新伙伴 🌸",
      "manager.list.library": "我的小伙伴 🐾",
      "manager.pets.aria": "宠物列表",
      "manager.pages.aria": "图鉴分页",
      "manager.previous": "‹ 上一页",
      "manager.next": "下一页 ›",
      "manager.footer.local": "小伙伴安全保存在本机 🏡",
      "manager.footer.source": "图鉴来自 codex-pets.net",
      "manager.detail.aria": "宠物详情",
      "manager.detail.close": "关闭详情",
      "manager.preview.idle": "待机预览 ✨",
      "manager.author": "作者",
      "manager.license": "许可",
      "manager.license.reading": "正在读取…",
      "manager.source": "来源",
      "manager.source.open": "打开来源 ↗",
      "manager.active.indicator": "✓ 正在桌面乖乖陪着你 🐾",
      "manager.import.pick": "点选一只小伙伴来预览",
      "manager.import": "领养到我的小伙伴 ✨",
      "manager.import.downloading": "正在接回家… 🐾",
      "manager.select": "邀它来桌面陪我 🐾",
      "manager.remove": "送别小伙伴（从本机移除）",
      "manager.remove.cancel": "留下小伙伴",
      "manager.remove.yes": "确认送走",
      "manager.detail.footnote": "素材仅保存在本机，不执行宠物包内的代码。",
      "manager.network.error":
        "呜呜，暂时连不上社区小花园呢 >_< 请检查 PI-Desktop 的网络或代理，本机小伙伴都还在哦 🐾",
      "manager.host.required": "请在 PI-Desktop 中打开像素宠物 🐾",
      "manager.pill.empty": "🌱 等一位小伙伴",
      "manager.name.empty": "等一位小伙伴 🌱",
      "manager.pick.pet": "在「我的小伙伴」里点选一只，邀它来桌面陪你吧 🐾",
      "manager.catalog.visit": "去社区花园里，遇见你的心动小可爱吧 ✨",
      "manager.pill.active": "🐾 正在乖乖陪你",
      "manager.count.match": "找到 {count} 只",
      "manager.count.page": "本页 {count} 只",
      "manager.count.total": "共 {count} 只小伙伴",
      "manager.count.cached": "展示上次逛到的花园",
      "manager.count.failed": "连接暂时中断",
      "manager.loading.catalog": "正在逛社区小花园… 🌸",
      "manager.connection.failed":
        "社区小花园暂时进不去啦 >_< 已领养的小伙伴不受影响哦！",
      "manager.retry": "重新连接 🔄",
      "manager.library.no.match": "我的小伙伴里没找到匹配的那一只呢 🐾",
      "manager.library.empty":
        "还没有领养小伙伴呢～快去社区花园挑一只可爱的吧 ✨",
      "manager.no.match": "没有找到匹配的小可爱呀～ 🔍",
      "manager.current": "✓ 陪伴中 🐾",
      "manager.detail.default": "社区像素宠物素材；领养后仅保存在本机使用。",
      "manager.author.missing": "未提供",
      "manager.license.local": "未单列（仅本机使用）",
      "manager.version": "V{version} 图集",
      "manager.category.local": "我的小伙伴 🐾",
      "manager.license.warning":
        "站点未提供单只宠物许可或上游校验和；下载后仅保存到本机使用。",
      "manager.scale.error": "保存大小没成功：{error}",
      "manager.library.error": "暂时读不到本机小伙伴列表呢。",
      "manager.catalog.error": "社区花园暂时连不上啦。",
      "manager.read.local": "正在唤醒小伙伴… 🐾",
      "manager.preview.loading": "正在校验并加载预览… ✨",
      "manager.preview.ready": "好啦，预览来咯 ✨",
      "manager.preview.unavailable": "预览暂不可用。",
      "manager.preview.download": "预览暂不可用，但依然可以直接领养哦 🐾",
      "manager.preview.error": "预览加载失败啦 >_<",
      "manager.widget.error": "暂时没能唤起悬浮宠物 >_<",
      "manager.downloaded": "耶！成功把「{name}」接回家啦 🎉🐾",
      "manager.download.error": "领养下载失败啦 >_<",
      "manager.pet.selected": "换好啦！新小伙伴已经在桌面等你咯 ✨",
      "manager.pet.select.error": "切换小伙伴没成功呢。",
      "manager.remove.confirm": "真的要送走「{name}」吗？🥺",
      "manager.removed": "轻轻挥挥手，已经从本机移除啦 🐾",
      "manager.remove.error": "移除失败啦 >_<",
      "manager.model.permission": "无法读取模型，请检查 PI-Desktop 插件权限。",
      "manager.summary.error": "无法读取摘要设置。",
      "manager.summary.save.error": "未保存摘要设置，请重新打开侧栏后再试。",
      "thinking.off": "关闭",
      "thinking.minimal": "极低",
      "thinking.low": "低",
      "thinking.medium": "中",
      "thinking.high": "高",
      "thinking.xhigh": "极高",
      "thinking.max": "最高",
      "thinking.auto": "自动",
      "thinking.none": "自动（不指定）",
      "thinking.noModel": "无可用模型",
      "widget.aria": "像素宠物挂件",
      "widget.activity.aria": "任务和消息",
      "widget.title": "宠物小本本",
      "widget.nav.back": "列表",
      "widget.nav.backAria": "返回任务列表",
      "widget.nav.aria": "快速切换任务",
      "widget.settings.toggle": "装扮小窗与可爱字体",
      "widget.settings.title": "小窗装扮 ✨",
      "widget.close": "合上小本本",
      "widget.settings.heading": "把小窗打扮成喜欢的样子呀 ✨",
      "widget.width": "面板宽度 · px",
      "widget.height": "面板高度 · px",
      "widget.maxTasks": "显示对话数量",
      "widget.fontSize": "文字大小",
      "widget.font.size": "文字大小",
      "widget.font.family": "可爱字体",
      "widget.font.pixel": "像素萌体（缝合像素）",
      "widget.font.cute": "软萌快乐体（站酷快乐）",
      "widget.font.hand": "清甜手帐体（霞鹜漫黑）",
      "widget.font.rounded": "软萌快乐体（站酷快乐）",
      "widget.font.sans": "清晰黑体",
      "widget.font.system": "系统字体",
      "widget.font.preview": "🐾 小宠物陪你聊天 · 123 ABC ✨",
      "widget.bubble.scope": "气泡实时范围",
      "widget.bubble.scope.quiet": "安静 · 仅完成与阻塞",
      "widget.bubble.scope.summary": "轻柔 · 进度小纸条（推荐）",
      "widget.bubble.scope.milestones": "适中 · 关键进展",
      "widget.bubble.scope.all": "全部实时 · 含工具与思考",
      "widget.bubble.size": "气泡大小",
      "widget.bubble.size.1": "迷你",
      "widget.bubble.size.2": "小巧",
      "widget.bubble.size.3": "标准",
      "widget.bubble.size.4": "偏大",
      "widget.bubble.size.5": "超大",
      "widget.bubble.size.small": "小",
      "widget.bubble.size.large": "大",
      "widget.settings.help":
        "仅影响头顶气泡，任务列表始终实时；打开小本本面板时自动静默气泡。",
      "widget.reset": "恢复默认",
      "widget.save": "保存装扮 ✨",
      "widget.hidePet": "暂时收起悬浮宠物 🌙",
      "widget.hidePet.confirm": "真的要让我先去休息吗？再点一次收起 🥺",
      "widget.hideSession": "隐藏",
      "widget.hideSession.title":
        "从宠物小本本中隐藏此对话（可在 Aa 设置中随时恢复）",
      "widget.hidden.title": "已隐藏的对话（{count}）",
      "widget.hidden.restore": "恢复显示",
      "widget.hidden.restoreAll": "全部恢复",
      "widget.hidden.done.title": "藏好啦 🐾",
      "widget.hidden.done.text":
        "这条对话已从小本本隐藏，随时可以在 Aa 设置里恢复哦 ✨",
      "widget.hidden.error": "咦，操作没成功呢 >_< 稍后再试试吧",
      "widget.md.copy": "复制",
      "widget.md.copied": "已复制 ✓",
      "widget.tasks.aria": "会话任务",
      "widget.task.hint": "点选一个会话，跳转查看上下文",
      "widget.chat.placeholder": "和它继续聊聊呀… ✨",
      "widget.chat.busyPlaceholder": "它正在努力干活中，稍等一下哦 🐾",
      "widget.send": "发送 ↗",
      "widget.bubble.aria": "宠物消息",
      "widget.bubble.idle": "乖乖陪着你 🐾",
      "widget.bubble.content": "消息内容",
      "widget.bubble.expand": "展开",
      "widget.bubble.collapse": "收起",
      "widget.bubble.previous": "上一条消息",
      "widget.bubble.next": "下一条消息",
      "widget.bubble.dismiss": "知道了 🐾",
      "widget.hide": "收起悬浮宠物",
      "widget.pet.aria": "像素宠物，右键或按 Enter 打开宠物小本本",
      "widget.pet.title": "左键拖动宠物 · 右键打开小本本 🐾",
      "widget.count.incomplete": "状态不全",
      "widget.count.running": "{count} 运行中 💪",
      "widget.count.running.bubble": "{count} 个运行中",
      "widget.count.shown": "最近 {count} 条",
      "widget.state.waiting": "等你确认 🥺",
      "widget.state.blocked": "被阻塞 · 等你确认 🥺",
      "widget.state.error": "出错啦 💦",
      "widget.state.completed": "搞定啦 ✨",
      "widget.state.done": "刚刚结束 🎉",
      "widget.state.summarizing": "写小纸条中… 📝",
      "widget.state.summaryError": "刚刚结束 🎉",
      "widget.state.working": "努力干活中 💪",
      "widget.state.idle": "摸鱼中",
      "widget.state.unknown": "未知",
      "widget.task.working":
        "正在努力干活中呀 (ง •̀_•́)ง 有新进展马上告诉你～ ✨",
      "widget.task.waiting":
        "主人快看！这里卡住啦，需要你拍板才能继续哦 🥺 快回原会话看看吧～",
      "widget.waiting.plan":
        "方案准备好啦！正等你审批拍板才能继续哦 🥺✨",
      "widget.waiting.permission":
        "需要你批准一下工具权限才能继续干活呀 🥺",
      "widget.waiting.ask":
        "有个小问题等你回答呀 🥺 快回原会话看看吧～",
      "widget.waiting.askQuestion":
        "有个选择题等你拍板 🥺「{question}」",
      "widget.ask.aria": "待回答的选择题",
      "widget.ask.badge": "等你做选择 🥺",
      "widget.ask.count": "共 {count} 题",
      "widget.ask.multi": "可多选",
      "widget.ask.single": "单选",
      "widget.ask.otherPlaceholder": "或者输入其他想法… ✨",
      "widget.ask.submit": "提交选择 ✨",
      "widget.ask.submitting": "提交中… 🐾",
      "widget.ask.skip": "跳过",
      "widget.ask.answered": "选择已提交啦 ✨ 任务继续干活中 🐾",
      "widget.ask.skipped": "已跳过这道选择题 🐾",
      "widget.ask.denied":
        "未授予提交授权，请在 PI-Desktop 弹窗中点击允许（支持本次会话记住）🐾",
      "widget.ask.expired": "这个问题已经在原会话处理过啦 🐾",
      "widget.ask.error": "提交没成功呢 >_< 再试一次或回原会话回答吧",
      "widget.phase.waitingModel": "正在认真思考下一步，马上就好呀 ✨",
      "widget.phase.waitingSubagents": "正在等子代理小伙伴回报进度 🐾",
      "widget.phase.compacting": "正在整理对话小本本的上下文 📝",
      "widget.phase.retrying": "网络有点小抖动，正在乖乖重试中 🔄",
      "widget.phase.recovering": "正在衔接恢复刚才的进度 ✨",
      "widget.tool.done": "刚跑完「{tool}」，继续推进中 🐾",
      "widget.tool.error": "「{tool}」遇到点小状况，正在排查 🔍",
      "widget.task.summarizing": "干完啦！正在帮你整理小纸条… 📝✨",
      "widget.task.completed": "叮咚～任务搞定啦！快来看看成果吧 🎉🐾",
      "widget.task.error": "呜呜，遇到一点小状况啦 >_< 去原会话看看详情吧 💦",
      "widget.task.summaryError":
        "任务完成啦～不过小纸条没写出来，点开能直接看对话哦 🐾",
      "widget.connection.title": "暂时连不上 PI-Desktop 啦 💦",
      "widget.connection.text":
        "请检查 PI-Desktop 的插件权限和连接，恢复后我会马上回来报到哦 🐾",
      "widget.count.stale": "更新中…",
      "widget.empty.tasks": "这里静悄悄的呢～ (｡･ω･｡)",
      "widget.empty.sessions": "暂时还看不到会话呢 🥺",
      "widget.empty.start":
        "快去 PI-Desktop 开启一段新对话，我会乖乖在这里帮你盯着进度哦 ✨",
      "widget.empty.permission": "请检查 PI-Desktop 中的插件权限哦 🐾",
      "widget.chat.target": "发给 {title}",
      "widget.dismiss.task": "确认「{title}」已完成",
      "widget.sprite.error.title": "哎呀，宠物衣服暂时没加载出来 💦",
      "widget.sprite.error.text": "先让像素小猫陪着你，我会再试一次哒 🐾",
      "widget.close.error.title": "暂时没能收起宠物 >_<",
      "widget.close.error.text": "稍后再试一次吧 🐾",
      "widget.dismiss.error.title": "这条提示没关掉呢 >_<",
      "widget.dismiss.error.text": "稍后再试一次吧 🐾",
      "widget.session.selected": "所选会话",
      "widget.send.progress": "正在帮你递小纸条… ✉️",
      "widget.send.done": "小纸条送到啦！✨",
      "widget.send.busy": "那边还在忙着呢，草稿帮你收好啦～ 🐾",
      "widget.send.unknown": "没确认送到呢 >_< 先去原会话看一眼吧 💦",
      "widget.settings.done.title": "哇！小窗变身成功啦 ✨",
      "widget.settings.done.text":
        "{width} × {height} px · 字号 {fontSize} px · 显示 {maxTasks} 条 🐾",
      "widget.settings.error.title": "哎呀，设置没保存成功 >_<",
      "widget.settings.error.text":
        "再点一次「保存装扮」吧～关闭设置页会恢复原来的样子哦。",
      "widget.settings.size.title": "这个尺寸放不下呀 >_<",
      "widget.settings.size.text":
        "宽度请填 280–1200，高度请填 240–1000 的整数哦 🐾",
      "widget.settings.load.title": "先用默认装扮陪着你 🐾",
      "widget.settings.load.text":
        "暂时没读到旧设置，随时可以在 Aa 里重新打扮哦 ✨",
      "widget.bridge.title": "请在 PI-Desktop 中唤起像素宠物 🐾",
      "widget.bridge.text": "这里暂时无法连接任务和保存设置。",
      "widget.summary.model.error": "所选摘要模型或思考强度不可用。",
      "widget.resize": "拖动调整大小；方向键微调",
      "widget.bubble.close": "关闭气泡",
      "widget.viewTask": "去看看 👀",
      "widget.viewSummary": "展开全文 ✨",
      "widget.moreTasks": "{count} 运行中 ›",
      "widget.steps": "实时进展 🐾",
      "widget.continue": "继续聊聊",
      "widget.openSession": "打开原会话 ↗",
      "widget.openError": "暂时打不开原会话呢 >_<",
      "widget.observedMinutes": "已观察 {count} 分钟",
      "widget.justStarted": "刚刚开始关注",
      "widget.progressNote": "根据最近可读取的公开消息整理，新进展可能稍有延迟哦 🐾",
      "widget.history.heading": "最近对话 · 共 {count} 轮 💬",
      "widget.history.loading": "正在翻小本本读取对话… 📖✨",
      "widget.history.empty": "这段对话还没有可展示的公开消息呢～ 🐾",
      "widget.history.permission": "暂时读不到消息呢 🥺 请检查 PI-Desktop 插件权限。",
      "widget.history.error": "呜呜，暂时没能读到历史对话 >_<",
      "widget.history.role.user": "🧑 我",
      "widget.history.role.assistant": "🐾 助手",
      "widget.history.streaming": "正在输入… ✨",
      "widget.history.more": "展开全文 ▾",
      "widget.history.less": "收起 ▴",
      "widget.summary.label": "✿ 宠物小纸条（完成摘要）",
      "widget.time.now": "刚刚",
      "widget.time.minutes": "{count} 分钟前",
      "widget.time.hours": "{count} 小时前",
      "widget.time.days": "{count} 天前",
    },
  };

  let locale = "zh-CN";
  let hostTheme = null;
  const darkQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

  function applyTheme(base) {
    const resolved =
      base === "light" || base === "dark"
        ? base
        : darkQuery?.matches
          ? "dark"
          : "light";
    document.documentElement.dataset.theme = resolved;
  }

  function applyAppearance(appearance) {
    if (appearance && typeof appearance === "object") {
      const candidate =
        appearance.base ?? appearance.colorScheme ?? appearance.resolvedTheme;
      if (candidate === "light" || candidate === "dark") {
        hostTheme = candidate;
      } else if (candidate === "system" || candidate === "auto") {
        hostTheme = null;
      }
      if (typeof appearance.locale === "string") setLocale(appearance.locale);
    }
    applyTheme(hostTheme);
  }

  const t = (key, values = {}) => {
    const text = copy[locale]?.[key] ?? copy["zh-CN"][key] ?? key;
    return text.replace(/\{(\w+)\}/g, (_match, name) =>
      String(values[name] ?? `{${name}}`),
    );
  };
  function apply(root = document) {
    document.documentElement.lang = locale;
    root.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    root.querySelectorAll("[data-i18n-title]").forEach((node) => {
      node.title = t(node.dataset.i18nTitle);
    });
    root.querySelectorAll("[data-i18n-aria]").forEach((node) => {
      node.setAttribute("aria-label", t(node.dataset.i18nAria));
    });
    root.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
      node.placeholder = t(node.dataset.i18nPlaceholder);
    });
  }
  function setLocale(value) {
    const next =
      typeof value === "string" && value.toLowerCase().startsWith("zh")
        ? "zh-CN"
        : "en";
    if (next === locale) return;
    locale = next;
    apply();
    window.dispatchEvent(new Event("pet-locale-changed"));
  }
  window.petI18n = {
    t,
    get locale() {
      return locale;
    },
    get theme() {
      return document.documentElement.dataset.theme || "light";
    },
    apply,
    applyAppearance,
    setLocale,
  };
  apply();
  applyTheme(null);

  const onMediaThemeChange = () => {
    if (!hostTheme) applyTheme(null);
  };
  if (darkQuery) {
    if (typeof darkQuery.addEventListener === "function") {
      darkQuery.addEventListener("change", onMediaThemeChange);
    } else if (typeof darkQuery.addListener === "function") {
      darkQuery.addListener(onMediaThemeChange);
    }
  }

  const unsubscribe = window.pluginBridge?.on?.(
    "appearance:changed",
    applyAppearance,
  );
  window.pluginBridge?.invoke?.("app.getAppearance")
    .then(applyAppearance)
    .catch(() => {});
  window.addEventListener(
    "pagehide",
    () => {
      unsubscribe?.();
      if (darkQuery) {
        if (typeof darkQuery.removeEventListener === "function") {
          darkQuery.removeEventListener("change", onMediaThemeChange);
        } else if (typeof darkQuery.removeListener === "function") {
          darkQuery.removeListener(onMediaThemeChange);
        }
      }
    },
    { once: true },
  );
})();
