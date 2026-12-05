# @hopeplayer/react

A thin React wrapper around [`<hope-player>`](https://www.npmjs.com/package/@hopeplayer/core) (`@hopeplayer/core`). Every prop is written straight to the element's `.options`, and `hp:*` custom events are bridged to `onReady`/`onPlay`/`onAdStart`/... callback props.

Full docs, live demos, and the options/theming/plugin reference: **[umutyaldiz.com/hopecoreplayer](https://umutyaldiz.com/hopecoreplayer)**

Safe with Next.js App Router: `@hopeplayer/core` is only dynamically imported inside a `useEffect` after mount, so nothing breaks in the server render chain.

## Install

```bash
npm install @hopeplayer/core @hopeplayer/react
```

```tsx
import { HopePlayer, type HopePlayerHandle } from '@hopeplayer/react';
import { useRef } from 'react';

const ref = useRef<HopePlayerHandle>(null);

<HopePlayer
    ref={ref}
    src="/video.mp4"
    locale="en"
    onPlay={() => console.log('playing')}
    onAdStart={(type) => console.log('ad', type)}
/>;

ref.current?.play();
```

## Reading the player state — `useHopeState`

Read the player state (`player.state`) outside the player. The component redraws only when the picked value changes; `undefined` until the player is ready.

```tsx
import { HopePlayer, useHopeState, type HopePlayerHandle } from '@hopeplayer/react';
import { useRef } from 'react';

function Watch() {
    const ref = useRef<HopePlayerHandle>(null);
    const paused = useHopeState(ref, (s) => s.paused);
    const second = useHopeState(ref, (s) => Math.floor(s.currentTime)); // once a second

    return (
        <>
            <HopePlayer ref={ref} src="/video.mp4" />
            <button onClick={() => (paused ? ref.current?.play() : ref.current?.pause())}>{paused === false ? 'Pause' : 'Play'}</button>
            <span>{second ?? 0} s</span>
        </>
    );
}
```

## License

MIT © [Umut Yaldız](https://www.umutyaldiz.com)
