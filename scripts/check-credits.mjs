import assert from 'node:assert/strict'
import {balance,enqueue,settleDemo} from '../src/credits.js'

let data = {profile:{credits:200},queue:[],messages:[],entries:[]}
data = settleDemo(enqueue(data,{id:'free-1'},false))
assert.equal(balance(data),200)
for (let index = 0; index < 20; index++) {
  data = enqueue(data,{id:'offline-' + index},true)
  assert.equal(balance(data),190 - 10 * index)
}
assert.equal(enqueue(data,{id:'refused'},true),null)
assert.equal(enqueue(data,{id:'offline-19'},true),data)
assert.equal(balance({...data,queue:[...data.queue,{id:'refused',cost:10,failed:true}]}),0)
data = settleDemo(data)
assert.equal(data.messages.length,21)
assert.equal(data.profile.credits,0)
assert.equal(data.entries.length,20)
assert.equal(settleDemo(data),data)
data = settleDemo(enqueue(data,{id:'free-2'},false))
assert.equal(data.messages.length,22)
assert.equal(balance(data),0)
console.log('Crédits locaux, file, gratuité et reprise vérifiés.')

