import SwiftUI

private enum WatchRoute: Hashable {
    case schedule(Int)
    case completed
    case quickAdd
}

enum WatchPalette {
    static let text = Color(hex: "#FFF5E9")
    static let secondary = Color(hex: "#CCB7A7")
    static let card = Color(hex: "#2A1E16")
    static let button = Color(hex: "#423024")
    static let track = Color(hex: "#574437")
    static let accent = Color(hex: "#F1BE8D")
    static let ink = Color(hex: "#331D10")
}

struct TodayView: View {
    @EnvironmentObject private var connectivity: WatchConnectivityService
    @State private var path: [WatchRoute] = []

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                if connectivity.snapshot == nil && !connectivity.isConfigured {
                    NotConfiguredView()
                        .navigationTitle("오늘 뭐해?")
                } else {
                    todayList
                }
            }
            .navigationDestination(for: WatchRoute.self) { route in
                switch route {
                case let .schedule(id):
                    if let item = connectivity.snapshot?.today.first(where: { $0.id == id }) {
                        WatchScheduleDetail(item: item) {
                            toggle(item)
                        }
                    } else {
                        WatchPage {
                            Text("이 일정을 찾을 수 없어요.")
                                .foregroundStyle(WatchPalette.secondary)
                        }
                    }
                case .completed:
                    WatchCompletion(
                        summary: connectivity.snapshot?.summary,
                        pendingCount: connectivity.pendingCount
                    ) {
                        path.removeAll()
                    }
                case .quickAdd:
                    WatchQuickAdd()
                }
            }
        }
        .tint(WatchPalette.accent)
    }

    private var todayList: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 6) {
                header
                if connectivity.isStale {
                    Label("최신 아님", systemImage: "exclamationmark.arrow.triangle.2.circlepath")
                        .font(.caption2)
                        .foregroundStyle(WatchPalette.accent)
                }
                if connectivity.pendingCount > 0 {
                    WatchPendingStatus(count: connectivity.pendingCount)
                }
                if let items = connectivity.snapshot?.today, !items.isEmpty {
                    ForEach(items) { item in
                        ScheduleRow(item: item) {
                            toggle(item)
                        } onOpen: {
                            path.append(.schedule(item.id))
                        }
                    }
                } else {
                    Text("오늘 일정이 없습니다")
                        .font(.footnote)
                        .foregroundStyle(WatchPalette.secondary)
                        .padding(.vertical, 6)
                }
                Button {
                    path.append(.quickAdd)
                } label: {
                    WatchActionLabel(title: "할 일 추가", icon: "plus", primary: false)
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
        }
        .refreshable {
            connectivity.requestSnapshot()
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 5) {
                Image("WatchMascot")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 23, height: 23)
                    .accessibilityHidden(true)
                Text("오늘 뭐해?")
                    .font(.headline)
                    .foregroundStyle(WatchPalette.text)
                Spacer(minLength: 4)
                Button {
                    connectivity.requestSnapshot()
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(WatchPalette.accent)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("새로고침")
            }

            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline) {
                    todayHeading
                    Spacer(minLength: 4)
                    summaryText
                }
                VStack(alignment: .leading, spacing: 3) {
                    todayHeading
                    summaryText
                }
            }

            if let summary = connectivity.snapshot?.summary, summary.total > 0 {
                WatchProgressBar(summary: summary)
            }
        }
    }

    private var todayHeading: some View {
        Text("오늘 할 일")
            .font(.title3.weight(.bold))
            .foregroundStyle(WatchPalette.text)
            .accessibilityAddTraits(.isHeader)
    }

    @ViewBuilder
    private var summaryText: some View {
        if let summary = connectivity.snapshot?.summary, summary.total > 0 {
            Text(summary.progressText)
                .font(.caption.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(WatchPalette.secondary)
                .fixedSize(horizontal: true, vertical: false)
                .accessibilityHidden(true)
        }
    }

    private func toggle(_ item: WatchScheduleItem) {
        guard let current = connectivity.snapshot?.today.first(where: { $0.id == item.id }) else { return }
        connectivity.sendToggle(for: current)
        if !current.isDone {
            path.append(.completed)
        }
    }
}

private struct WatchScheduleDetail: View {
    let item: WatchScheduleItem
    let onToggle: () -> Void

    private var startText: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "ko_KR")
        formatter.timeZone = item.displayTimeZone
        formatter.dateStyle = .medium
        formatter.timeStyle = .short
        formatter.doesRelativeDateFormatting = true
        return formatter.string(from: item.startDate)
    }

    var body: some View {
        WatchPage {
            VStack(alignment: .leading, spacing: 9) {
                HStack(spacing: 6) {
                    Text(item.categoryLabel)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(WatchPalette.text)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 3)
                        .background(WatchPalette.button, in: Capsule())
                    Circle()
                        .fill(Color(hex: item.categoryColor))
                        .frame(width: 8, height: 8)
                        .accessibilityHidden(true)
                }

                Text(item.title)
                    .font(.title3.weight(.bold))
                    .foregroundStyle(WatchPalette.text)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)

                Label(startText, systemImage: "calendar")
                    .font(.footnote)
                    .foregroundStyle(WatchPalette.secondary)
                    .fixedSize(horizontal: false, vertical: true)

                Button(action: onToggle) {
                    WatchActionLabel(
                        title: item.isDone ? "미완료로 변경" : "완료하기",
                        icon: item.isDone ? "arrow.uturn.backward" : "checkmark",
                        primary: !item.isDone
                    )
                }
                .buttonStyle(.plain)
                .padding(.top, 3)
            }
        }
    }
}

private struct WatchCompletion: View {
    let summary: Summary?
    let pendingCount: Int
    let onReturn: () -> Void

    var body: some View {
        WatchPage {
            VStack(spacing: 6) {
                Image("WatchMascot")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 82, height: 74)
                    .overlay(alignment: .bottomTrailing) {
                        Image(systemName: "checkmark.circle.fill")
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(WatchPalette.ink, WatchPalette.accent)
                            .font(.system(size: 21, weight: .bold))
                    }
                    .accessibilityHidden(true)

                Text("하나 해냈어요!")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(WatchPalette.text)
                    .accessibilityAddTraits(.isHeader)

                if let summary, summary.total > 0 {
                    Text("오늘 \(summary.progressText)")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(WatchPalette.secondary)
                        .monospacedDigit()
                        .accessibilityHidden(true)
                    WatchProgressBar(summary: summary)
                        .padding(.horizontal, 8)
                }

                if pendingCount > 0 {
                    WatchPendingStatus(count: pendingCount)
                }

                Button(action: onReturn) {
                    WatchActionLabel(title: "목록으로")
                }
                .buttonStyle(.plain)
                .padding(.top, 3)
            }
            .multilineTextAlignment(.center)
        }
    }
}

private struct WatchQuickAdd: View {
    var body: some View {
        WatchPage {
            VStack(spacing: 12) {
                Text("할 일 추가")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(WatchPalette.text)
                    .accessibilityAddTraits(.isHeader)

                Image(systemName: "iphone")
                    .font(.system(size: 32, weight: .medium))
                    .foregroundStyle(WatchPalette.accent)
                    .accessibilityHidden(true)

                Text("iPhone에서 계속")
                    .font(.headline)
                    .foregroundStyle(WatchPalette.text)

                Text("오늘뭐해 앱의 일정 추가 화면을 열어 주세요.")
                    .font(.footnote)
                    .foregroundStyle(WatchPalette.secondary)

                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 10) {
                        voiceHint
                        typingHint
                    }
                    VStack(spacing: 5) {
                        voiceHint
                        typingHint
                    }
                }
                .font(.caption2)
                .foregroundStyle(WatchPalette.secondary)
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(WatchPalette.card, in: RoundedRectangle(cornerRadius: 12))
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
        }
    }

    private var voiceHint: some View {
        Label("음성 입력", systemImage: "mic")
            .fixedSize(horizontal: true, vertical: false)
    }

    private var typingHint: some View {
        Label("직접 입력", systemImage: "keyboard")
            .fixedSize(horizontal: true, vertical: false)
    }
}

private struct WatchPage<Content: View>: View {
    @ViewBuilder let content: () -> Content

    var body: some View {
        ScrollView {
            content()
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
        }
    }
}

private struct WatchProgressBar: View {
    let summary: Summary

    var body: some View {
        GeometryReader { geometry in
            ZStack(alignment: .leading) {
                Capsule().fill(WatchPalette.track)
                Capsule()
                    .fill(WatchPalette.accent)
                    .frame(width: geometry.size.width * summary.progress)
            }
        }
        .frame(height: 7)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(summary.progressText)
    }
}

private struct WatchPendingStatus: View {
    let count: Int

    var body: some View {
        Label("동기화 대기 \(count)", systemImage: "arrow.triangle.2.circlepath")
            .font(.caption2)
            .foregroundStyle(WatchPalette.secondary)
    }
}

private struct WatchActionLabel: View {
    let title: String
    var icon: String? = nil
    var primary = true

    var body: some View {
        HStack(spacing: 5) {
            if let icon {
                Image(systemName: icon)
                    .accessibilityHidden(true)
            }
            Text(title)
                .multilineTextAlignment(.center)
        }
        .font(.headline)
        .foregroundStyle(primary ? WatchPalette.ink : WatchPalette.text)
        .frame(maxWidth: .infinity, minHeight: 42)
        .padding(.horizontal, 7)
        .background(primary ? WatchPalette.accent : WatchPalette.button, in: RoundedRectangle(cornerRadius: 15))
    }
}

private extension Summary {
    var progressText: String {
        "\(done) / \(total) 완료"
    }

    var progress: Double {
        guard total > 0 else { return 0 }
        return min(1, max(0, Double(done) / Double(total)))
    }
}
