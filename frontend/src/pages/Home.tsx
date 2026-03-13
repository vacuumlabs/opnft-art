import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useState, useEffect } from 'react';
import { Separator } from '@/components/ui/separator';

const FEATURES = [
    {
        icon: (
            <svg
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                viewBox="0 0 24 24"
            >
                <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                />
            </svg>
        ),
        title: 'OPNet Native',
        desc: 'Built exclusively for the OPNet ecosystem with deep protocol integration and native smart contract support.',
    },
    {
        icon: (
            <svg
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                viewBox="0 0 24 24"
            >
                <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                />
            </svg>
        ),
        title: 'Trustless Ownership',
        desc: 'Every asset is secured on-chain. No intermediaries, no custodians — just pure decentralized ownership.',
    },
    {
        icon: (
            <svg
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                viewBox="0 0 24 24"
            >
                <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
                />
            </svg>
        ),
        title: 'Instant Settlement',
        desc: 'Trades execute and settle in seconds. Experience the speed of next-generation blockchain infrastructure.',
    },
];

export default function Home() {
    const [mounted, setMounted] = useState(false);
    useEffect(() => {
        setTimeout(() => setMounted(true), 50);
    }, []);

    return (
        <div className="relative h-full bg-background    font-sans overflow-hidden">
            {/* Background grid */}
            <div className="absolute inset-0 opacity-[0.03] pointer-events-none [background-image:linear-gradient(rgba(231,32,118,0.8)_1px,transparent_1px),linear-gradient(90deg,rgba(231,32,118,0.8)_1px,transparent_1px)] [background-size:80px_80px]" />

            {/* Ambient orbs */}
            <div className="absolute -top-48 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full bg-primary/10 blur-[100px] pointer-events-none" />
            <div className="absolute bottom-1/4 -right-32 w-96 h-96 rounded-full bg-primary/10 blur-[80px] pointer-events-none" />
            <div className="absolute top-1/2 -left-24 w-72 h-72 rounded-full bg-primary/10 blur-[80px] pointer-events-none" />

            {/* ── HERO ── */}
            <section className="relative flex min-h-[calc(100vh-73px)] flex-col items-center justify-center px-6 py-24 text-center">
                {/* Eyebrow badge */}
                <div
                    className={`mb-8 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/5 px-4 py-1.5 text-xs tracking-widest uppercase text-primary/80 transition-all duration-700 ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`}
                >
                    <span className="size-1.5 rounded-full bg-primary shadow-[0_0_6px_theme(colors.primary.DEFAULT)]" />
                    Now Live on OPNet Testnet
                </div>

                {/* Headline */}
                <div
                    className={`relative mb-6 transition-all duration-700 delay-100 ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}
                >
                    <div className="absolute -inset-4 rounded-full bg-primary/10 blur-3xl" />
                    <h1 className="relative font-display text-6xl font-bold tracking-tighter text-foreground sm:text-8xl uppercase drop-shadow-[0_0_40px_rgba(231,32,118,0.5)]">
                        opnft
                        <br />
                        <span className="text-primary drop-shadow-[0_0_30px_rgba(231,32,118,0.8)]">
                            .art
                        </span>
                    </h1>
                </div>

                {/* Subheading */}
                <p
                    className={`mb-12 max-w-lg text-base leading-relaxed font-light text-muted-foreground/60 transition-all duration-700 delay-200 ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'}`}
                >
                    Discover, collect, and trade extraordinary NFTs on the OPNet protocol. A new era
                    of decentralized ownership begins here.
                </p>

                {/* CTAs */}
                <div
                    className={`flex flex-col gap-4 sm:flex-row transition-all duration-700 delay-300 ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'}`}
                >
                    <Button
                        asChild
                        size="lg"
                        className="h-14 px-10 text-base font-display tracking-widest uppercase bg-primary hover:bg-primary/90 text-primary-foreground transition-all"
                    >
                        <Link to="/explore">Explore Collections</Link>
                    </Button>
                    <Button
                        asChild
                        variant="outline"
                        size="lg"
                        className="h-14 px-10 text-base font-display tracking-widest uppercase border-primary/40 text-foreground hover:bg-primary/10 hover:text-primary hover:border-primary transition-all"
                    >
                        <a href="https://docs.opnet.org" target="_blank" rel="noopener noreferrer">
                            Documentation
                        </a>
                    </Button>
                </div>
            </section>

            {/* Divider */}
            <Separator />

            {/* ── FEATURES ── */}
            <section className="relative mx-auto max-w-5xl px-6 py-28">
                <div className="mb-16 text-center">
                    <p className="mb-3 text-xs tracking-widest uppercase text-primary/70">
                        Why OPNet
                    </p>
                    <h2 className="font-display text-4xl font-bold tracking-tight uppercase sm:text-5xl drop-shadow-[0_0_20px_rgba(231,32,118,0.3)]">
                        Built Different
                    </h2>
                </div>

                <div className="grid gap-6 sm:grid-cols-3">
                    {FEATURES.map(({ icon, title, desc }) => (
                        <div
                            key={title}
                            className="group relative rounded-2xl border border-primary/10 bg-primary/[0.03] p-6 transition-all duration-300 hover:bg-primary/[0.06] hover:border-primary/30 hover:shadow-[0_0_30px_rgba(231,32,118,0.1)]"
                        >
                            <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                {icon}
                            </div>
                            <h3 className="mb-2 font-display text-sm font-bold uppercase tracking-wider text-foreground">
                                {title}
                            </h3>
                            <p className="text-sm leading-relaxed font-light text-muted-foreground/50">
                                {desc}
                            </p>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── CTA BANNER ── */}
            <section className="relative mx-auto max-w-5xl px-6 pb-28">
                <div className="relative overflow-hidden rounded-3xl border border-primary/20 bg-primary/[0.06] px-10 py-16 text-center shadow-[inset_0_1px_0_rgba(231,32,118,0.1)]">
                    <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-80 h-40 rounded-full bg-primary/20 blur-3xl pointer-events-none" />
                    <p className="mb-2 text-xs tracking-widest uppercase text-primary/60">
                        Ready to start?
                    </p>
                    <h2 className="mb-4 font-display text-3xl font-bold uppercase tracking-tight sm:text-4xl drop-shadow-[0_0_20px_rgba(231,32,118,0.4)]">
                        Your Collection Awaits
                    </h2>
                    <p className="mx-auto mb-10 max-w-md text-sm leading-relaxed font-light text-muted-foreground/50">
                        opnft.art — the powerful NFT marketplace on OPNet.
                    </p>
                    <Button
                        asChild
                        size="lg"
                        className="h-14 px-12 text-base font-display tracking-widest uppercase bg-primary hover:bg-primary/90 text-primary-foreground shadow-[0_0_30px_rgba(231,32,118,0.5)] hover:shadow-[0_0_45px_rgba(231,32,118,0.7)] transition-all hover:scale-105"
                    >
                        <Link to="/explore">Start Exploring</Link>
                    </Button>
                </div>
            </section>
        </div>
    );
}
