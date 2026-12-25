# @wada-wada/ppmd

PPMd (variant H, the one of 7-Zip) in TypeScript, for short texts, with a model that can learn a text before it codes. It has no dependencies and no DOM, so it runs in a page, in a Worker, and in Node.

It exists for the links of the app (`#script=…`, `#scenario=…`): a script of a few KB has to fit in an address. There PPMd with a dictionary makes links 25 to 38% shorter than gzip, and the dictionary is a few KB (see [`apps/web/src/share/`](../../apps/web/src/share/)). The package does not know about links: bytes in, bytes out.

## Usage

```ts
import { compress, decompress } from '@wada-wada/ppmd'

const packed = compress(new TextEncoder().encode(text))
const back = decompress(packed) // Uint8Array, equal to what went in
```

With a dictionary, a text the model learns first, in the same way on both sides. Whatever the texts have in common with it costs next to nothing:

```ts
const dictionary = new TextEncoder().encode('const ctx = new AudioContext()\n…')
const packed = compress(bytes, { dictionary })
decompress(packed, { dictionary })
```

### Options

All of them are part of the format: a stream is read only with the options it was made with.

| Option       | Default   | Holds                                                                                             |
| ------------ | --------- | ------------------------------------------------------------------------------------------------- |
| `order`      | `13`      | the longest context, 2 to 64. Higher finds longer repeats and costs memory                        |
| `memSize`    | `1 << 22` | bytes of the model, 2 KB and more. A full model restarts, and a dictionary learned before is gone |
| `dictionary` |           | a `Uint8Array` the model learns before it codes. The order of its parts matters little            |
| `maxLength`  | `1 << 22` | `decompress` only: refuses a stream that says it has more bytes. A link is not to be trusted      |

The model goes through text at about 5 MB a second (in Node, for text like the examples), and its memory is allocated for each call. Size `memSize` to the dictionary and the texts: a dictionary of 5 KB and scripts of 30 KB are far from the 4 MB default.

## The stream

`varint(length)`, then the bytes of the range coder of 7z (the one PPMd7 is paired with in 7-Zip), without what a short text does not need:

- the zero byte that it starts with is not written;
- the end is the shortest value that decodes, and the zeros it ends with are not written (the decoder reads zeros past the end). The last few bytes may therefore differ from 7-Zip's, and nothing else does.

There is no checksum and no end mark. A stream that was cut short reads as zeros past its end and can come back as something else, without an error. A caller that cares keeps a check of its own, as the links do (a byte, in front).

`decompress` throws on a bad length, one above `maxLength`, and an impossible code. It does not allocate before it has checked the length.

## How it was made

A port of `Ppmd7.c`, `Ppmd7Enc.c` and `Ppmd7Dec.c` (Igor Pavlov, public domain, after PPMd var.H by Dmitry Shkarin, public domain), kept close to the C code so that it can be read next to it: one arena of bytes, pointers as offsets, the same sub-allocator. It is not fast and not small on purpose: it does not need to be, for a few KB. Priming is the encoder with a coder that writes nothing.

`tests/reference-vectors.ts` holds streams that the C code wrote (through [pyppmd](https://github.com/miurahr/pyppmd), `Ppmd7Encoder`), with a model that restarts again and again, blocks that are glued and shrunk, and every byte value. The tests read them, and write them again but for the last few bytes. When they pass, this is the model of 7-Zip, bit for bit. To add a vector, make one with pyppmd, take off the first byte of its output, and put the length in front as a varint.

The streams are the range-coded part of what 7-Zip writes for PPMd, but a `.7z` file is a container that this package does not read or write.
