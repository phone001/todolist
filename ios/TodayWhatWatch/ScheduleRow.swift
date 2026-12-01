import SwiftUI

struct ScheduleRow: View {
    let item: WatchScheduleItem
    let onToggle: () -> Void
    let onOpen: () -> Void

    private var timeText: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "ko_KR")
        formatter.dateFormat = "HH:mm"
        formatter.timeZone = item.displayTimeZone
        return formatter.string(from: item.startDate)
    }

    private var isOverdue: Bool {
        !item.isDone && item.startDate < Date()
    }

    var body: some View {
        HStack(spacing: 0) {
            Button(action: onToggle) {
                Image(systemName: item.isDone ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 23, weight: .semibold))
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(
                        item.isDone ? WatchPalette.ink : WatchPalette.secondary,
                        WatchPalette.accent
                    )
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(item.isDone ? "미완료로 변경" : "완료하기")
            .accessibilityHint(Text(item.title))

            Button(action: onOpen) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 4) {
                        Text(item.title)
                            .font(.headline)
                            .foregroundStyle(WatchPalette.text)
                            .lineLimit(2)
                        if item.isHighPriority {
                            Image(systemName: "exclamationmark.circle.fill")
                                .font(.caption2)
                                .foregroundStyle(WatchPalette.accent)
                                .accessibilityLabel("중요")
                        }
                    }
                    Text("\(timeText) · \(item.categoryLabel)")
                        .font(.caption2)
                        .foregroundStyle(isOverdue ? WatchPalette.accent : WatchPalette.secondary)
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .padding(.trailing, 7)
                .padding(.vertical, 3)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("일정 상세 보기")
        }
        .background(WatchPalette.card, in: RoundedRectangle(cornerRadius: 13))
    }
}

extension Color {
    /// '#RRGGBB' 문자열 → Color. 파싱 실패 시 기존 기본색을 사용한다.
    init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.hasPrefix("#") { s.removeFirst() }
        guard s.count == 6, let value = UInt32(s, radix: 16) else {
            self = .gray
            return
        }
        let r = Double((value >> 16) & 0xFF) / 255.0
        let g = Double((value >> 8) & 0xFF) / 255.0
        let b = Double(value & 0xFF) / 255.0
        self = Color(red: r, green: g, blue: b)
    }
}
