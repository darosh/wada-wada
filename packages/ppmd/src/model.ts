// PPMd variant H, ported from Igor Pavlov's Ppmd7.c (public domain, after Dmitry Shkarin's PPMd var.H).
// The model lives in one byte arena, the way the C code does when it is not built with PPMD_32BIT:
// every pointer is an offset into `mem`, 0 is null.
//
// Context, 12 bytes:  numStats u16 | summFreq u16 | stats u32 | suffix u32
//   a context with one state keeps it inline at +2 (symbol, freq, successor u32), over summFreq and stats.
// State, 6 bytes:     symbol u8 | freq u8 | successor u32
// Free node, 12 bytes: stamp u16 | nu u16 | next u32 | prev u32 (free-list link is the u32 at +0)

const MAX_FREQ = 124
const UNIT_SIZE = 12
const INT_BITS = 7
const PERIOD_BITS = 7
const BIN_SCALE = 1 << (INT_BITS + PERIOD_BITS)
const N_INDEXES = 38
const MAX_ORDER = 64
const DUMMY_SEE = 25 * 16

const MIN_ORDER = 2
const MIN_MEM_SIZE = 1 << 11

const EXP_ESCAPE = [25, 14, 9, 7, 5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2]
const INIT_BIN_ESC = [0x3cdd, 0x1f3f, 0x59bf, 0x48f3, 0x64a1, 0x5abc, 0x6632, 0x6051]

const indx2Units = new Uint8Array(N_INDEXES)
const units2Indx = new Uint8Array(128)
const ns2BSIndx = new Uint8Array(256)
const ns2Indx = new Uint8Array(256)
const hb2Flag = new Uint8Array(256)
{
  for (let i = 0, k = 0; i < N_INDEXES; i++) {
    let step = i >= 12 ? 4 : (i >> 2) + 1
    do units2Indx[k++] = i
    while (--step)
    indx2Units[i] = k
  }
  ns2BSIndx[0] = 0
  ns2BSIndx[1] = 2
  ns2BSIndx.fill(4, 2, 11)
  ns2BSIndx.fill(6, 11)
  let i = 0
  for (; i < 3; i++) ns2Indx[i] = i
  for (let m = i, k = 1; i < 256; i++) {
    ns2Indx[i] = m
    if (--k === 0) k = ++m - 2
  }
  hb2Flag.fill(8, 0x40)
}

/** What a model needs from a coder: the encoder writes, the priming sink only lets the model learn. */
export interface Sink {
  encode(start: number, size: number, total: number): void
  bit0(size0: number): void
  bit1(size0: number): void
}

/** What the model needs from a decoder. */
export interface Source {
  threshold(total: number): number
  decode(start: number, size: number): void
  bit(size0: number): number
}

export const nullSink: Sink = { encode() {}, bit0() {}, bit1() {} }

export class Ppmd7 {
  readonly size: number
  readonly maxOrder: number
  private readonly alignOffset: number
  private readonly mem: Uint8Array
  private readonly dv: DataView

  private minContext = 0
  private maxContext = 0
  private foundState = 0
  private orderFall = 0
  private initEsc = 0
  private prevSuccess = 0
  private hiBitsFlag = 0
  private runLength = 0
  private initRL = 0
  private glueCount = 0
  private loUnit = 0
  private hiUnit = 0
  private text = 0
  private unitsStart = 0
  private escFreq = 0

  private readonly freeList = new Uint32Array(N_INDEXES)
  private readonly seeSumm = new Uint16Array(DUMMY_SEE + 1)
  private readonly seeShift = new Uint8Array(DUMMY_SEE + 1)
  private readonly seeCount = new Uint8Array(DUMMY_SEE + 1)
  private readonly binSumm = new Uint16Array(128 * 64)
  private readonly ps = new Uint32Array(MAX_ORDER)
  private readonly tmp = new Uint8Array(UNIT_SIZE)
  private readonly charMask = new Uint8Array(256)
  private readonly psDec = new Uint32Array(256)

  constructor(maxOrder: number, memSize: number) {
    if (!(maxOrder >= MIN_ORDER && maxOrder <= MAX_ORDER))
      throw new RangeError('PPMd order out of range')
    if (!(memSize >= MIN_MEM_SIZE && memSize <= 0x7fffffff - 12 * 3))
      throw new RangeError('PPMd memory out of range')
    this.size = memSize
    this.maxOrder = maxOrder
    this.alignOffset = 4 - (memSize & 3)
    this.mem = new Uint8Array(this.alignOffset + memSize + UNIT_SIZE)
    this.dv = new DataView(this.mem.buffer)
    this.restartModel()
    this.seeShift[DUMMY_SEE] = PERIOD_BITS
    this.seeSumm[DUMMY_SEE] = 0
    this.seeCount[DUMMY_SEE] = 64
  }

  /** Teaches the model a text without coding anything. Encoder and decoder must prime alike. */
  prime(bytes: Uint8Array): void {
    for (let i = 0; i < bytes.length; i++) this.encodeSymbol(nullSink, bytes[i])
  }

  // ---- arena access ----
  private u16(o: number) {
    return this.dv.getUint16(o, true)
  }
  private setU16(o: number, v: number) {
    this.dv.setUint16(o, v, true)
  }
  private u32(o: number) {
    return this.dv.getUint32(o, true)
  }
  private setU32(o: number, v: number) {
    this.dv.setUint32(o, v, true)
  }

  // ---- allocator ----
  private insertNode(node: number, indx: number) {
    this.setU32(node, this.freeList[indx])
    this.freeList[indx] = node
  }

  private removeNode(indx: number) {
    const node = this.freeList[indx]
    this.freeList[indx] = this.u32(node)
    return node
  }

  private splitBlock(ptr: number, oldIndx: number, newIndx: number) {
    const nu = indx2Units[oldIndx] - indx2Units[newIndx]
    ptr += indx2Units[newIndx] * UNIT_SIZE
    let i = units2Indx[nu - 1]
    if (indx2Units[i] !== nu) {
      const k = indx2Units[--i]
      this.insertNode(ptr + k * UNIT_SIZE, nu - k - 1)
    }
    this.insertNode(ptr, i)
  }

  private glueFreeBlocks() {
    const head = this.alignOffset + this.size
    let n = head
    this.glueCount = 255

    // a doubly-linked list of all the free blocks
    for (let i = 0; i < N_INDEXES; i++) {
      const nu = indx2Units[i]
      let next = this.freeList[i]
      this.freeList[i] = 0
      while (next !== 0) {
        const node = next
        this.setU32(node + 4, n)
        this.setU32(n + 8, node)
        n = node
        next = this.u32(node)
        this.setU16(node, 0)
        this.setU16(node + 2, nu)
      }
    }
    this.setU16(head, 1)
    this.setU32(head + 4, n)
    this.setU32(n + 8, head)
    if (this.loUnit !== this.hiUnit) this.setU16(this.loUnit, 1)

    // glue neighbours
    while (n !== head) {
      const node = n
      let nu = this.u16(node + 2)
      for (;;) {
        const node2 = node + nu * UNIT_SIZE
        nu += this.u16(node2 + 2)
        if (this.u16(node2) !== 0 || nu >= 0x10000) break
        const prev = this.u32(node2 + 8)
        const next = this.u32(node2 + 4)
        this.setU32(prev + 4, next)
        this.setU32(next + 8, prev)
        this.setU16(node + 2, nu)
      }
      n = this.u32(node + 4)
    }

    // fill the lists again
    for (n = this.u32(head + 4); n !== head;) {
      let node = n
      const next = this.u32(node + 4)
      let nu = this.u16(node + 2)
      for (; nu > 128; nu -= 128, node += 128 * UNIT_SIZE) this.insertNode(node, N_INDEXES - 1)
      let i = units2Indx[nu - 1]
      if (indx2Units[i] !== nu) {
        const k = indx2Units[--i]
        this.insertNode(node + k * UNIT_SIZE, nu - k - 1)
      }
      this.insertNode(node, i)
      n = next
    }
  }

  private allocUnitsRare(indx: number): number {
    if (this.glueCount === 0) {
      this.glueFreeBlocks()
      if (this.freeList[indx] !== 0) return this.removeNode(indx)
    }
    let i = indx
    do {
      if (++i === N_INDEXES) {
        const numBytes = indx2Units[indx] * UNIT_SIZE
        this.glueCount--
        if (this.unitsStart - this.text > numBytes) return (this.unitsStart -= numBytes)
        return 0
      }
    } while (this.freeList[i] === 0)
    const ret = this.removeNode(i)
    this.splitBlock(ret, i, indx)
    return ret
  }

  private allocUnits(indx: number): number {
    if (this.freeList[indx] !== 0) return this.removeNode(indx)
    const numBytes = indx2Units[indx] * UNIT_SIZE
    if (numBytes <= this.hiUnit - this.loUnit) {
      const ret = this.loUnit
      this.loUnit += numBytes
      return ret
    }
    return this.allocUnitsRare(indx)
  }

  private shrinkUnits(oldPtr: number, oldNU: number, newNU: number): number {
    const i0 = units2Indx[oldNU - 1]
    const i1 = units2Indx[newNU - 1]
    if (i0 === i1) return oldPtr
    if (this.freeList[i1] !== 0) {
      const ptr = this.removeNode(i1)
      this.mem.copyWithin(ptr, oldPtr, oldPtr + newNU * UNIT_SIZE)
      this.insertNode(oldPtr, i0)
      return ptr
    }
    this.splitBlock(oldPtr, i0, i1)
    return oldPtr
  }

  // ---- model ----
  private restartModel() {
    const { mem } = this
    this.freeList.fill(0)
    this.text = this.alignOffset
    this.hiUnit = this.text + this.size
    this.loUnit = this.unitsStart =
      this.hiUnit - Math.floor(Math.floor(this.size / 8) / UNIT_SIZE) * 7 * UNIT_SIZE
    this.glueCount = 0

    this.orderFall = this.maxOrder
    this.runLength = this.initRL = -(this.maxOrder < 12 ? this.maxOrder : 12) - 1
    this.prevSuccess = 0

    this.hiUnit -= UNIT_SIZE
    this.minContext = this.maxContext = this.hiUnit
    this.setU32(this.minContext + 8, 0)
    this.setU16(this.minContext, 256)
    this.setU16(this.minContext + 2, 256 + 1)
    this.foundState = this.loUnit
    this.loUnit += (256 / 2) * UNIT_SIZE
    this.setU32(this.minContext + 4, this.foundState)
    for (let i = 0; i < 256; i++) {
      const s = this.foundState + i * 6
      mem[s] = i
      mem[s + 1] = 1
      this.setU32(s + 2, 0)
    }

    for (let i = 0; i < 128; i++)
      for (let k = 0; k < 8; k++) {
        const val = BIN_SCALE - Math.floor(INIT_BIN_ESC[k] / (i + 2))
        for (let m = 0; m < 64; m += 8) this.binSumm[i * 64 + k + m] = val
      }

    for (let i = 0; i < 25; i++)
      for (let k = 0; k < 16; k++) {
        const s = i * 16 + k
        this.seeShift[s] = PERIOD_BITS - 4
        this.seeSumm[s] = (5 * i + 10) << (PERIOD_BITS - 4)
        this.seeCount[s] = 4
      }
  }

  private successor(s: number) {
    return this.u32(s + 2)
  }
  private setSuccessor(s: number, v: number) {
    this.setU32(s + 2, v)
  }

  private copyState(dst: number, src: number) {
    this.mem.copyWithin(dst, src, src + 6)
  }
  private swapStates(a: number, b: number) {
    const { mem, tmp } = this
    tmp.set(mem.subarray(a, a + 6))
    mem.copyWithin(a, b, b + 6)
    mem.set(tmp.subarray(0, 6), b)
  }

  private createSuccessors(skip: boolean): number {
    const { mem, ps } = this
    let c = this.minContext
    const upBranch = this.successor(this.foundState)
    const fSym = mem[this.foundState]
    let numPs = 0
    if (!skip) ps[numPs++] = this.foundState

    while (this.u32(c + 8) !== 0) {
      c = this.u32(c + 8)
      let s: number
      if (this.u16(c) !== 1) {
        s = this.u32(c + 4)
        while (mem[s] !== fSym) s += 6
      } else s = c + 2
      const successor = this.successor(s)
      if (successor !== upBranch) {
        c = successor
        if (numPs === 0) return c
        break
      }
      ps[numPs++] = s
    }

    const upSym = mem[upBranch]
    const upSucc = upBranch + 1
    let upFreq: number
    if (this.u16(c) === 1) upFreq = mem[c + 3]
    else {
      let s = this.u32(c + 4)
      while (mem[s] !== upSym) s += 6
      const cf = mem[s + 1] - 1
      const s0 = this.u16(c + 2) - this.u16(c) - cf
      upFreq =
        (1 +
          (2 * cf <= s0 ? (5 * cf > s0 ? 1 : 0) : Math.floor((2 * cf + 3 * s0 - 1) / (2 * s0)))) &
        255
    }

    do {
      let c1: number
      if (this.hiUnit !== this.loUnit) c1 = this.hiUnit -= UNIT_SIZE
      else if (this.freeList[0] !== 0) c1 = this.removeNode(0)
      else {
        c1 = this.allocUnitsRare(0)
        if (!c1) return 0
      }
      this.setU16(c1, 1)
      mem[c1 + 2] = upSym
      mem[c1 + 3] = upFreq
      this.setU32(c1 + 4, upSucc)
      this.setU32(c1 + 8, c)
      this.setSuccessor(ps[--numPs], c1)
      c = c1
    } while (numPs !== 0)
    return c
  }

  // oxlint-disable-next-line complexity -- a port of Ppmd7.c: kept line for line so it can be checked against it
  private updateModel() {
    const { mem } = this
    const fs = this.foundState
    const fSym = mem[fs]
    let fSuccessor = this.successor(fs)

    if (mem[fs + 1] < MAX_FREQ / 4 && this.u32(this.minContext + 8) !== 0) {
      const c = this.u32(this.minContext + 8)
      if (this.u16(c) === 1) {
        const s = c + 2
        if (mem[s + 1] < 32) mem[s + 1]++
      } else {
        let s = this.u32(c + 4)
        if (mem[s] !== fSym) {
          do s += 6
          while (mem[s] !== fSym)
          if (mem[s + 1] >= mem[s - 6 + 1]) {
            this.swapStates(s, s - 6)
            s -= 6
          }
        }
        if (mem[s + 1] < MAX_FREQ - 9) {
          mem[s + 1] += 2
          this.setU16(c + 2, this.u16(c + 2) + 2)
        }
      }
    }

    if (this.orderFall === 0) {
      this.minContext = this.maxContext = this.createSuccessors(true)
      if (this.minContext === 0) {
        this.restartModel()
        return
      }
      this.setSuccessor(this.foundState, this.minContext)
      return
    }

    mem[this.text++] = fSym
    let successor = this.text
    if (this.text >= this.unitsStart) {
      this.restartModel()
      return
    }

    if (fSuccessor !== 0) {
      if (fSuccessor <= successor) {
        const cs = this.createSuccessors(false)
        if (cs === 0) {
          this.restartModel()
          return
        }
        fSuccessor = cs
      }
      if (--this.orderFall === 0) {
        successor = fSuccessor
        if (this.maxContext !== this.minContext) this.text--
      }
    } else {
      this.setSuccessor(this.foundState, successor)
      fSuccessor = this.minContext
    }

    const ns = this.u16(this.minContext)
    const s0 = this.u16(this.minContext + 2) - ns - (mem[this.foundState + 1] - 1)

    for (let c = this.maxContext; c !== this.minContext; c = this.u32(c + 8)) {
      const ns1 = this.u16(c)
      if (ns1 !== 1) {
        if ((ns1 & 1) === 0) {
          // room for one more state: grow by one unit
          const oldNU = ns1 >> 1
          const i = units2Indx[oldNU - 1]
          if (i !== units2Indx[oldNU]) {
            const ptr = this.allocUnits(i + 1)
            if (!ptr) {
              this.restartModel()
              return
            }
            const oldPtr = this.u32(c + 4)
            mem.copyWithin(ptr, oldPtr, oldPtr + oldNU * UNIT_SIZE)
            this.insertNode(oldPtr, i)
            this.setU32(c + 4, ptr)
          }
        }
        const sf0 = this.u16(c + 2)
        this.setU16(
          c + 2,
          sf0 + (2 * ns1 < ns ? 1 : 0) + 2 * (4 * ns1 <= ns && sf0 <= 8 * ns1 ? 1 : 0),
        )
      } else {
        const s = this.allocUnits(0)
        if (!s) {
          this.restartModel()
          return
        }
        this.copyState(s, c + 2)
        this.setU32(c + 4, s)
        let f = mem[s + 1]
        f = f < MAX_FREQ / 4 - 1 ? f << 1 : MAX_FREQ - 4
        mem[s + 1] = f
        this.setU16(c + 2, f + this.initEsc + (ns > 3 ? 1 : 0))
      }

      const summ = this.u16(c + 2)
      let cf = 2 * mem[this.foundState + 1] * (summ + 6)
      const sf = s0 + summ
      if (cf < 6 * sf) {
        cf = 1 + (cf > sf ? 1 : 0) + (cf >= 4 * sf ? 1 : 0)
        this.setU16(c + 2, summ + 3)
      } else {
        cf = 4 + (cf >= 9 * sf ? 1 : 0) + (cf >= 12 * sf ? 1 : 0) + (cf >= 15 * sf ? 1 : 0)
        this.setU16(c + 2, summ + cf)
      }
      const s = this.u32(c + 4) + ns1 * 6
      this.setSuccessor(s, successor)
      mem[s] = fSym
      mem[s + 1] = cf
      this.setU16(c, ns1 + 1)
    }
    this.maxContext = this.minContext = fSuccessor
  }

  private rescale() {
    const { mem, tmp } = this
    const mc = this.minContext
    const stats = this.u32(mc + 4)
    let s = this.foundState

    // the found state goes first
    tmp.set(mem.subarray(s, s + 6))
    if (s !== stats) mem.copyWithin(stats + 6, stats, s)
    mem.set(tmp.subarray(0, 6), stats)
    s = stats

    let escFreq = this.u16(mc + 2) - mem[s + 1]
    mem[s + 1] += 4
    const adder = this.orderFall !== 0 ? 1 : 0
    mem[s + 1] = (mem[s + 1] + adder) >> 1
    let sumFreq = mem[s + 1]

    let i = this.u16(mc) - 1
    do {
      s += 6
      escFreq -= mem[s + 1]
      mem[s + 1] = (mem[s + 1] + adder) >> 1
      sumFreq += mem[s + 1]
      if (mem[s + 1] > mem[s - 6 + 1]) {
        let s1 = s
        tmp.set(mem.subarray(s1, s1 + 6))
        const tFreq = tmp[1]
        do {
          this.copyState(s1, s1 - 6)
          s1 -= 6
        } while (s1 !== stats && tFreq > mem[s1 - 6 + 1])
        mem.set(tmp.subarray(0, 6), s1)
      }
    } while (--i)

    if (mem[s + 1] === 0) {
      const numStats = this.u16(mc)
      i = 0
      do {
        i++
        s -= 6
      } while (mem[s + 1] === 0)
      escFreq += i
      const newNum = numStats - i
      this.setU16(mc, newNum)
      if (newNum === 1) {
        tmp.set(mem.subarray(stats, stats + 6))
        do {
          tmp[1] = tmp[1] - (tmp[1] >> 1)
          escFreq >>= 1
        } while (escFreq > 1)
        this.insertNode(stats, units2Indx[((numStats + 1) >> 1) - 1])
        this.foundState = mc + 2
        mem.set(tmp.subarray(0, 6), this.foundState)
        return
      }
      const n0 = (numStats + 1) >> 1
      const n1 = (newNum + 1) >> 1
      if (n0 !== n1) this.setU32(mc + 4, this.shrinkUnits(stats, n0, n1))
    }
    this.setU16(mc + 2, sumFreq + escFreq - (escFreq >> 1))
    this.foundState = this.u32(mc + 4)
  }

  /** The SEE context for an escape; the escape frequency comes out in `this.escFreq`. */
  private makeEscFreq(numMasked: number): number {
    const mc = this.minContext
    const ns = this.u16(mc)
    let see: number
    if (ns !== 256) {
      const nonMasked = ns - numMasked
      see =
        ns2Indx[nonMasked - 1] * 16 +
        (nonMasked < (this.u16(this.u32(mc + 8)) - ns) >>> 0 ? 1 : 0) +
        2 * (this.u16(mc + 2) < 11 * ns ? 1 : 0) +
        4 * (numMasked > nonMasked ? 1 : 0) +
        this.hiBitsFlag
      const r = this.seeSumm[see] >> this.seeShift[see]
      this.seeSumm[see] -= r
      this.escFreq = r + (r === 0 ? 1 : 0)
    } else {
      see = DUMMY_SEE
      this.escFreq = 1
    }
    return see
  }

  private seeUpdate(see: number) {
    if (this.seeShift[see] < PERIOD_BITS && --this.seeCount[see] === 0) {
      this.seeSumm[see] <<= 1
      this.seeCount[see] = 3 << this.seeShift[see]++
    }
  }

  private nextContext() {
    const c = this.successor(this.foundState)
    if (this.orderFall === 0 && c > this.text) this.minContext = this.maxContext = c
    else this.updateModel()
  }

  private update1() {
    const { mem } = this
    let s = this.foundState
    mem[s + 1] += 4
    this.setU16(this.minContext + 2, this.u16(this.minContext + 2) + 4)
    if (mem[s + 1] > mem[s - 6 + 1]) {
      this.swapStates(s, s - 6)
      this.foundState = s -= 6
      if (mem[s + 1] > MAX_FREQ) this.rescale()
    }
    this.nextContext()
  }

  private update1_0() {
    const { mem } = this
    const mc = this.minContext
    this.prevSuccess = 2 * mem[this.foundState + 1] > this.u16(mc + 2) ? 1 : 0
    this.runLength += this.prevSuccess
    this.setU16(mc + 2, this.u16(mc + 2) + 4)
    mem[this.foundState + 1] += 4
    if (mem[this.foundState + 1] > MAX_FREQ) this.rescale()
    this.nextContext()
  }

  private updateBin() {
    const { mem } = this
    const f = this.foundState + 1
    mem[f] = mem[f] + (mem[f] < 128 ? 1 : 0)
    this.prevSuccess = 1
    this.runLength++
    this.nextContext()
  }

  private update2() {
    const { mem } = this
    const mc = this.minContext
    this.setU16(mc + 2, this.u16(mc + 2) + 4)
    mem[this.foundState + 1] += 4
    if (mem[this.foundState + 1] > MAX_FREQ) this.rescale()
    this.runLength = this.initRL
    this.updateModel()
  }

  /** Index of the probability of a one-state context; also sets `hiBitsFlag`. */
  private binIndex(): number {
    const { mem } = this
    const mc = this.minContext
    this.hiBitsFlag = hb2Flag[mem[this.foundState]]
    return (
      (mem[mc + 3] - 1) * 64 +
      this.prevSuccess +
      ns2BSIndx[this.u16(this.u32(mc + 8)) - 1] +
      this.hiBitsFlag +
      2 * hb2Flag[mem[mc + 2]] +
      ((this.runLength >> 26) & 0x20)
    )
  }

  // ---- coding ----
  encodeSymbol(rc: Sink, symbol: number) {
    const { mem, charMask } = this
    if (this.u16(this.minContext) !== 1) {
      let s = this.u32(this.minContext + 4)
      const summFreq = this.u16(this.minContext + 2)
      if (mem[s] === symbol) {
        rc.encode(0, mem[s + 1], summFreq)
        this.foundState = s
        this.update1_0()
        return
      }
      this.prevSuccess = 0
      let sum = mem[s + 1]
      let i = this.u16(this.minContext) - 1
      do {
        s += 6
        if (mem[s] === symbol) {
          rc.encode(sum, mem[s + 1], summFreq)
          this.foundState = s
          this.update1()
          return
        }
        sum += mem[s + 1]
      } while (--i)

      this.hiBitsFlag = hb2Flag[mem[this.foundState]]
      charMask.fill(0xff)
      charMask[mem[s]] = 0
      i = this.u16(this.minContext) - 1
      do {
        s -= 6
        charMask[mem[s]] = 0
      } while (--i)
      rc.encode(sum, summFreq - sum, summFreq)
    } else {
      const bi = this.binIndex()
      const prob = this.binSumm[bi]
      const s = this.minContext + 2
      if (mem[s] === symbol) {
        rc.bit0(prob)
        this.binSumm[bi] =
          prob + (1 << INT_BITS) - ((prob + (1 << (PERIOD_BITS - 2))) >> PERIOD_BITS)
        this.foundState = s
        this.updateBin()
        return
      }
      rc.bit1(prob)
      const next = prob - ((prob + (1 << (PERIOD_BITS - 2))) >> PERIOD_BITS)
      this.binSumm[bi] = next
      this.initEsc = EXP_ESCAPE[next >> 10]
      charMask.fill(0xff)
      charMask[mem[s]] = 0
      this.prevSuccess = 0
    }
    for (;;) {
      const numMasked = this.u16(this.minContext)
      do {
        this.orderFall++
        const suffix = this.u32(this.minContext + 8)
        if (suffix === 0) return // not in the root: the symbol is not a byte
        this.minContext = suffix
      } while (this.u16(this.minContext) === numMasked)

      const see = this.makeEscFreq(numMasked)
      const escFreq = this.escFreq
      let s = this.u32(this.minContext + 4)
      let sum = 0
      let i = this.u16(this.minContext)
      do {
        const cur = mem[s]
        if (cur === symbol) {
          const low = sum
          const s1 = s
          do {
            sum += mem[s + 1] & charMask[mem[s]]
            s += 6
          } while (--i)
          rc.encode(low, mem[s1 + 1], sum + escFreq)
          this.seeUpdate(see)
          this.foundState = s1
          this.update2()
          return
        }
        sum += mem[s + 1] & charMask[cur]
        charMask[cur] = 0
        s += 6
      } while (--i)

      rc.encode(sum, escFreq, sum + escFreq)
      this.seeSumm[see] += sum + escFreq
    }
  }

  /** The next byte, or -1 if the stream says the symbol is not one, -2 if it is not a stream. */
  decodeSymbol(rc: Source): number {
    const { mem, charMask, psDec } = this
    if (this.u16(this.minContext) !== 1) {
      let s = this.u32(this.minContext + 4)
      const summFreq = this.u16(this.minContext + 2)
      const count = rc.threshold(summFreq)
      let hiCnt = mem[s + 1]
      if (count < hiCnt) {
        rc.decode(0, hiCnt)
        this.foundState = s
        const symbol = mem[s]
        this.update1_0()
        return symbol
      }
      this.prevSuccess = 0
      let i = this.u16(this.minContext) - 1
      do {
        s += 6
        hiCnt += mem[s + 1]
        if (hiCnt > count) {
          rc.decode(hiCnt - mem[s + 1], mem[s + 1])
          this.foundState = s
          const symbol = mem[s]
          this.update1()
          return symbol
        }
      } while (--i)
      if (count >= summFreq) return -2
      this.hiBitsFlag = hb2Flag[mem[this.foundState]]
      rc.decode(hiCnt, summFreq - hiCnt)
      charMask.fill(0xff)
      charMask[mem[s]] = 0
      i = this.u16(this.minContext) - 1
      do {
        s -= 6
        charMask[mem[s]] = 0
      } while (--i)
    } else {
      const bi = this.binIndex()
      const prob = this.binSumm[bi]
      if (rc.bit(prob) === 0) {
        this.binSumm[bi] =
          prob + (1 << INT_BITS) - ((prob + (1 << (PERIOD_BITS - 2))) >> PERIOD_BITS)
        this.foundState = this.minContext + 2
        const symbol = mem[this.foundState]
        this.updateBin()
        return symbol
      }
      const next = prob - ((prob + (1 << (PERIOD_BITS - 2))) >> PERIOD_BITS)
      this.binSumm[bi] = next
      this.initEsc = EXP_ESCAPE[next >> 10]
      charMask.fill(0xff)
      charMask[mem[this.minContext + 2]] = 0
      this.prevSuccess = 0
    }
    for (;;) {
      const numMasked = this.u16(this.minContext)
      do {
        this.orderFall++
        const suffix = this.u32(this.minContext + 8)
        if (suffix === 0) return -1
        this.minContext = suffix
      } while (this.u16(this.minContext) === numMasked)

      let hiCnt = 0
      let s = this.u32(this.minContext + 4)
      let i = 0
      const num = this.u16(this.minContext) - numMasked
      do {
        if (charMask[mem[s]]) {
          hiCnt += mem[s + 1]
          psDec[i++] = s
        }
        s += 6
      } while (i !== num)

      const see = this.makeEscFreq(numMasked)
      const freqSum = this.escFreq + hiCnt
      const count = rc.threshold(freqSum)

      if (count < hiCnt) {
        let k = 0
        hiCnt = 0
        while ((hiCnt += mem[psDec[k] + 1]) <= count) k++
        s = psDec[k]
        rc.decode(hiCnt - mem[s + 1], mem[s + 1])
        this.seeUpdate(see)
        this.foundState = s
        const symbol = mem[s]
        this.update2()
        return symbol
      }
      if (count >= freqSum) return -2
      rc.decode(hiCnt, freqSum - hiCnt)
      this.seeSumm[see] += freqSum
      do charMask[mem[psDec[--i]]] = 0
      while (i !== 0)
    }
  }
}
