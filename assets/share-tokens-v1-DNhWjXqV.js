var e=`# Tokens the link dictionary teaches the model, joined by spaces. Drafted by apps/web/scripts/share-dictionary.ts.
# Frozen once links are made with it: a change is the next version.
"bus"
"cells"
"compressor"
"destination"
"instrument:playPiano"
"instruments"
"keyboard:keys"
"keyboards"
"keys"
"midi"
"midiOut"
"midiout:out"
"monitors"
"out"
"text"
"tips"
"to"
'@wada-wada/runtime'
'HRTF'
'bandpass'
'defaultValue'
'gain'
'highpass'
'k-rate'
'lowpass'
'maxValue'
'minValue'
'sawtooth'
'sine'
'square'
'triangle'
0
0.001
0.002
0.01
0.011
0.02
0.03
0.04
0.05
0.06
0.07
0.08
0.09
0.1
0.11
0.12
0.125
0.15
0.18
0.2
0.25
0.3
0.35
0.4
0.45
0.5
0.6
0.7
0.8
0.9
1
1.2
1.5
10
100
1000
11
12
1200
127
130
16
1800
2
2.5
20
2000
220
23
24
250
262
3
3.5
30
300
32
4
40
440
44100
45
48
5
50
500
5000
55
554.37
6
60
6000
62
64
65
659.25
67
69
7
72
8
80
8000
880
9
A
Audio
AudioBuffer
AudioBufferSourceNode
AudioContext
AudioNode
AudioParam
AudioParams
AudioWorklet
AudioWorkletNode
AudioWorkletProcessor
Based
BiquadFilterNode
Brightest
C
Changes
ChannelMergerNode
Clock
ConstantSourceNode
Control
ConvolverNode
Defaults
Delay
DelayNode
DynamicsCompressorNode
Each
Every
Filter
Float32Array
GainNode
High
Hz
I
II
It
JavaScript
L
LFO
MIDI
MIT
Math
Object
One
OscillatorNode
PannerNode
Parameters
PeriodicWave
Press
Q
R
Reports
Sources
StereoPannerNode
Struck
Studio
The
UI
WaveShaperNode
Web
_
a
above
abs
addModule
after
again
air
alive
all
allpass
amp
an
and
any
apart
app
are
args
around
as
at
attack
audioWorklet
automationRate
await
away
back
band
bar
be
beat
beating
behave
behind
between
bit
bits
blob
block
brightness
buf
buffer
built
bus
but
by
c
calls
can
cancelAndHoldAtTime
ch
chain
channel
channels
chord
chorus
class
clock
com
come
composite
composites
compressor
connect
connectable
connects
console
const
constant
constructor
context
converts
convolver
copy
count
cps
ctx
current
currentTime
curve
cutoff
dB
damper
damping
darker
data
decay
default
defaultValue
defineProperty
delay
delayTime
depth
destination
detune
detuned
die
dies
disconnect
does
doubles
down
drift
drop
drums
dry
duration
e
each
echo
echoes
eight
electronic
else
end
enumerable
env
envelope
every
example
exp
exponentialRampToValueAtTime
extends
falls
feedback
fetch
few
file
filter
filters
final
first
float
floor
for
forEach
freesound
frequency
from
function
fundamental
gain
gains
generated
get
getChannelData
github
gives
glide
global
go
hair
half
has
hat
hats
hear
held
here
high
holding
holds
https
hz
i
if
imag
import
impulse
in
inL
inR
index
info
inner
input
inputs
instrument
into
is
it
its
itself
js
k
key
keyboard
keys
kick
knee
knows
l
last
left
length
lengths
let
lets
level
levels
lfo
lfoDepth
line
linearRampToValueAtTime
lines
long
loop
loud
low
lower
lowpass
made
major
makes
map
master
max
maxValue
meant
merge
middle
midi
min
minValue
mix
mixing
modulator
move
moves
ms
n
name
never
new
next
no
node
nodes
noise
not
note
notes
now
number
numberOfChannels
numberOfInputs
numberOfOutputs
of
offset
on
once
one
ones
only
open
or
order
original
osc
oscillator
others
out
outL
outR
output
outputChannelCount
outputs
overtones
own
p
pad
pan
panner
panningModel
parallel
param
parameter
parameterDescriptors
parameters
params
pass
pattern
per
percussive
periodicWave
piano
pianoTone
pitch
place
play
playHat
playKick
playSnare
played
plays
pluck
plucked
points
port
positionX
positionZ
pow
predelay
process
processor
properties
prototype
pulse
pulses
quick
quieter
rand
random
range
rate
rather
ratio
reaches
real
redirected
registerProcessor
release
released
resonance
resonant
response
return
returns
reverb
right
ring
rings
round
runtime
s
same
sample
sampleRate
samples
saws
scale
scaled
scheduled
second
seconds
see
seed
seeded
sequencer
set
setInterval
setTargetAtTime
setValueAtTime
shape
shared
short
shorter
side
signal
sine
size
slice
slow
slower
small
snare
so
soft
something
sound
source
sources
space
speed
spread
sqrt
start
static
stays
steps
stereo
stop
stops
strike
string
string1
string2
strings
strong
struck
studio
style
sum
summed
super
sweep
swell
t
tail
taken
takes
target
than
that
the
their
them
themselves
then
there
they
third
this
three
threshold
through
time
times
tip
to
tone
tremolo
triangle
true
tuned
two
type
until
up
usage
use
used
v
value
velocity
verb
vibrato
vibratoDepth
view
voice
voices
void
wada
wave
waves
way
webaudio
wet
what
whatever
when
which
while
whose
with
x
%%
# Below this line the text is taken as it is, newlines and all, after the tokens: the shapes of what our files
# have besides code. A directive and the layout block at the end of a file. Not a comment: this line is text too.
/// index.js
/** @tip  */
/** @info  */
/** @slider 0 1 0.01 */
/** @label  */
/**
 * @instrument
 * @param {number} hz
 * @param {number} time
 * @param {number} velocity
 * @param {number} duration
 * @param {number} midi
 * @returns {{ release(time: number): void }}
 */

/* @wada
{
  "keyboards": {
    "keys": {"instruments":["play"]}
  },
  "pads": {"instruments":["play"]},
  "cells": {
    "destination": [0,0],
    "bus": [-1,0],
    "instrument:play": [0,-1],
    "keyboard:keys": [-2,-1]
  },
  "tips": {"tip:@1": {"text": ""}},
  "infos": {},
  "sliders": {}
}
*/

# the lines of a scenario, as packages/scenario/README.md has them
add <nodeType> [as <alias>]
connect <from> <to> [param]
disconnect <edge>
delete <node>
setParam <node> <param> <number>
setProp <node> <prop> <value>
move <node> <q> <r> [floor]
group <name> <member>...
ungroup <name>
mute <node> on
mute <node> off
bypass <node> on
bypass <node> off
solo <node> on
solo <node> off
clip <node> start
clip <node> stop
play <instrument> [note]
setSource
end
setLines <from> <to>
end
newFile
undo
run
stop
try
open editor
close editor
theme <name>
camera <x> <y> <z> <reach> <tilt> <yaw>
screenshot [name]
select <node>
select none
show hud
hide hud
show info
hide info
show debug
hide debug
load example <name>
wait <ms>
speed <factor>
reset restart
expect restart <n>
expect pending true
expect pending false
expect node <id> [type <T>]
expect no node <id>
expect edge <from>><to>
expect no edge <from>><to>
expect muted <node> on
expect soloed <node> off
expect bypassed <node> on
expect param <node> <param> = <number>
expect param <node> <param> < <number>
expect param <node> <param> > <number>
expect code contains <text>
expect code lacks <text>
expect check clean
expect check <code>
expect peak < <number>
expect rms > <number>
expect error <code>
# gap: what it should be
`;export{e as default};