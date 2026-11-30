import assert from 'node:assert/strict'
import {resolveAudioSource,syncAudioElementSource} from '../src/audio-source.js'

const local={id:'private-track',url:'https://private.example/local.mp3'}
const remote={id:'room-track',url:'https://storage.example/signed-room.mp3'}
assert.equal(resolveAudioSource({remote:true,remoteTrack:null,sharedTrackId:'room-track',localTrack:local}),undefined)
assert.equal(resolveAudioSource({remote:true,remoteTrack:local,sharedTrackId:'room-track',localTrack:local}),undefined)
assert.equal(resolveAudioSource({remote:true,remoteTrack:remote,sharedTrackId:'room-track',localTrack:local}),remote.url)
assert.equal(resolveAudioSource({remote:false,remoteTrack:remote,sharedTrackId:'room-track',localTrack:local}),local.url)
const attributes=new Map(),loads=[]
const element={getAttribute:key=>attributes.has(key)?attributes.get(key):null,set src(value){attributes.set('src',value)},removeAttribute:key=>attributes.delete(key),load:()=>loads.push('load'),pause:()=>loads.push('pause')}
assert.equal(syncAudioElementSource(element,local.url),true)
assert.equal(syncAudioElementSource(element,local.url),false,'Le rendu ne doit pas recharger le morceau déjà démarré au clic.')
assert.equal(syncAudioElementSource(element,remote.url),true)
assert.equal(loads.filter(item=>item==='load').length,2)
assert.equal(syncAudioElementSource(element,undefined),true)
console.log('Source partagée exacte et changements de piste sans rechargement concurrent vérifiés.')
