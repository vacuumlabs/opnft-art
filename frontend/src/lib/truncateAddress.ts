export function truncateAddress(typed: unknown, head = 6, tail = 4) {
    if (typed === null || typed === undefined) {
        return '';
    }

    const value = String(typed);
    if (value.length <= head + tail) return value;
    return `${value.slice(0, head)}…${value.slice(-tail)}`;
}
