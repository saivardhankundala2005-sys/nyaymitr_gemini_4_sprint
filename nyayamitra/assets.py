"""Reusable Lucide-style inline SVG icons and subtle legal SVG illustrations."""


def lucide_icon(name: str, color: str = "#635BDB", size: int = 18) -> str:
    paths = {
        "scale": (
            '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/>'
            '<path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/>'
            '<path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>'
        ),
        "search-check": (
            '<path d="m8 11 2 2 4-4"/><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'
        ),
        "file-search": (
            '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>'
            '<path d="M14 2v6h6"/><circle cx="11.5" cy="14.5" r="2.5"/><path d="M13.3 16.3 15 18"/>'
        ),
        "file-pen-line": (
            '<path d="m18 5-2.414-2.414A2 2 0 0 0 14.172 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2"/>'
            '<path d="M21.378 12.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>'
        ),
        "folder-kanban": (
            '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>'
            '<path d="M8 10v4"/><path d="M12 10v2"/><path d="M16 10v6"/>'
        ),
        "calendar-days": (
            '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/>'
            '<path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/>'
            '<path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/>'
        ),
        "shield-check": (
            '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>'
            '<path d="m9 12 2 2 4-4"/>'
        ),
        "git-branch": (
            '<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/>'
            '<circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>'
        ),
        "landmark": (
            '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/>'
            '<line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/>'
            '<line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>'
        ),
        "bot": (
            '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/>'
            '<path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>'
        ),
        "bell-ring": (
            '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'
        ),
        "clock": '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
        "check-circle": '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
        "alert-circle": '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
        "graduation-cap": (
            '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/>'
            '<path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>'
        ),
    }
    body = paths.get(name, paths["scale"])
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 24 24" '
        f'fill="none" stroke="{color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" '
        f'style="vertical-align:middle; flex-shrink:0;">{body}</svg>'
    )


def status_badge(status: str) -> str:
    s = (status or "Active").lower()
    if "active" in s or "resolved" in s or "completed" in s:
        icon = lucide_icon("check-circle", "#16A37A", 13)
        bg, fg = "rgba(22, 163, 122, 0.12)", "#16A37A"
    elif "urgent" in s or "overdue" in s:
        icon = lucide_icon("alert-circle", "#DC5252", 13)
        bg, fg = "rgba(220, 82, 82, 0.12)", "#DC5252"
    else:
        icon = lucide_icon("clock", "#635BDB", 13)
        bg, fg = "rgba(99, 91, 219, 0.12)", "#635BDB"
    return (
        f'<span style="display:inline-flex; align-items:center; gap:0.3rem; background:{bg}; color:{fg}; '
        f'font-size:0.71rem; font-weight:600; padding:0.16rem 0.58rem; border-radius:999px;">'
        f'{icon}<span>{status}</span></span>'
    )


def supreme_court_watermark_svg() -> str:
    """Subtle low-contrast architectural Supreme Court of India SVG for hero header."""
    return """
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 110" width="230" height="96" aria-hidden="true" style="opacity:0.22;">
        <g fill="none" stroke="#635BDB" stroke-width="1.6" stroke-linejoin="round">
            <path d="M130 12 C110 12 96 26 96 44 L164 44 C164 26 150 12 130 12 Z" fill="#8B7CF6" fill-opacity="0.16"/>
            <line x1="130" y1="4" x2="130" y2="12"/>
            <rect x="86" y="44" width="88" height="8" rx="1"/>
            <polygon points="74,52 186,52 130,36" fill="#635BDB" fill-opacity="0.08"/>
            <line x1="88" y1="52" x2="88" y2="92"/>
            <line x1="104" y1="52" x2="104" y2="92"/>
            <line x1="120" y1="52" x2="120" y2="92"/>
            <line x1="140" y1="52" x2="140" y2="92"/>
            <line x1="156" y1="52" x2="156" y2="92"/>
            <line x1="172" y1="52" x2="172" y2="92"/>
            <rect x="34" y="62" width="44" height="30"/>
            <rect x="182" y="62" width="44" height="30"/>
            <line x1="46" y1="62" x2="46" y2="92"/>
            <line x1="60" y1="62" x2="60" y2="92"/>
            <line x1="200" y1="62" x2="200" y2="92"/>
            <line x1="214" y1="62" x2="214" y2="92"/>
            <rect x="20" y="92" width="220" height="7" rx="1" fill="#635BDB" fill-opacity="0.12"/>
            <line x1="10" y1="103" x2="250" y2="103"/>
        </g>
    </svg>
    """
