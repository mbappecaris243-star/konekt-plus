export const price = 10

export function balance(data) {
  const reserved = data.queue.reduce((sum,row) => sum + (row.failed ? 0 : row.cost),0)
  return Math.max(0,(data.profile?.credits ?? 0) - reserved)
}

export function enqueue(data, message, offline) {
  if (data.queue.some(row => row.id === message.id)) return data
  const cost = offline ? price : 0
  if (cost && balance(data) < cost) return null
  return {...data,queue:[...data.queue,{...message,cost,queued:true}]}
}

export function settleDemo(data) {
  const sent = data.queue.filter(row => !row.failed)
  if (!sent.length) return data
  return {...data,
    profile:{...data.profile,credits:balance(data)},
    messages:[...data.messages,...sent.map(({queued,...row}) => row)],
    entries:[...sent.filter(row => row.cost).map(row => ({id:row.id,delta:-row.cost,reference:row.id})),...data.entries],
    queue:data.queue.filter(row => row.failed)
  }
}

