/** Always IIML's own time, wherever the page is made or read. */
export const When = ({ at }: { at: string }) => <time dateTime={at}>{new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(at))}</time>;
