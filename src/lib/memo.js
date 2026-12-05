export function extractTitle(content) {
  const firstLine = content.split('\n')[0].trim()
  const title = firstLine.replace(/^#+/, '').trim()
  return title !== '' ? title : '無題'
}
