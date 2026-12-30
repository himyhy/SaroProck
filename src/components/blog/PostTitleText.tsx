// 让 Agent-VScreen、ERP/MES 等名称优先整词换行，整行放不下时仍可折行。
export default function PostTitleText({ title }: { title: string }) {
  const parts = [];
  let start = 0;
  for (const match of title.matchAll(/[a-z0-9]+(?:[-/][a-z0-9]+)+/gi)) {
    parts.push(
      title.slice(start, match.index),
      <span key={match.index} className="inline-block max-w-full">
        {match[0]}
      </span>,
    );
    start = match.index + match[0].length;
  }
  return (
    <>
      {parts}
      {title.slice(start)}
    </>
  );
}
