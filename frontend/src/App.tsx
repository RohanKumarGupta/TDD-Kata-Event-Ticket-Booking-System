import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  CircleUserRound,
  Disc3,
  MapPin,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  TicketCheck,
  X,
} from 'lucide-react';

type User = {
  id: number;
  name: string;
  email: string;
  role: 'user' | 'admin';
};

type EventItem = {
  id: number;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: number;
  seatsAvailable: number;
};

type Booking = {
  id: number;
  eventId: number;
  eventCode: string;
  eventName: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: number;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: 'confirmed' | 'cancelled';
};

type AuthResponse = { token: string; user: User };

const categories = ['All events', 'Concert', 'Conference', 'Sports', 'Theatre'];
const API_BASE = '/api';

function readStoredUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem('eventhub_user') ?? 'null') as User | null;
  } catch {
    return null;
  }
}

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('eventhub_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...options.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Something went wrong. Please try again.');
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function money(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function eventDate(value: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', options).format(new Date(value));
}

function categoryColor(category: string): string {
  const normalized = category.toLowerCase();
  return ['concert', 'conference', 'sports', 'theatre'].includes(normalized) ? normalized : 'other';
}

function App() {
  const [user, setUser] = useState<User | null>(readStoredUser);
  const [page, setPage] = useState<'events' | 'bookings' | 'manage'>('events');
  const [events, setEvents] = useState<EventItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [category, setCategory] = useState('All events');
  const [searchText, setSearchText] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [bookingEventId, setBookingEventId] = useState<number | null>(null);
  const [ticketCounts, setTicketCounts] = useState<Record<number, number>>({});
  const [authMode, setAuthMode] = useState<'login' | 'register' | null>(null);
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [eventModal, setEventModal] = useState<EventItem | 'new' | null>(null);
  const [eventError, setEventError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchText.trim()) params.set('query', searchText.trim());
      if (category !== 'All events') params.set('category', category.toLowerCase());
      if (priceMax) params.set('priceMax', priceMax);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', `${dateTo}T23:59:59`);
      const endpoint = params.size ? `/events/search?${params.toString()}` : '/events';
      setEvents(await api<EventItem[]>(endpoint));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load events.');
    } finally {
      setLoading(false);
    }
  }, [category, dateFrom, dateTo, priceMax, searchText]);

  const loadBookings = useCallback(async () => {
    if (!user) {
      setBookings([]);
      return;
    }
    try {
      setBookings(await api<Booking[]>('/bookings/me'));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load your bookings.');
    }
  }, [user]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const featuredEvent = useMemo(() => events[0], [events]);
  const isAdmin = user?.role === 'admin';

  function setSession(session: AuthResponse) {
    localStorage.setItem('eventhub_token', session.token);
    localStorage.setItem('eventhub_user', JSON.stringify(session.user));
    setUser(session.user);
    setAuthMode(null);
    setAuthError('');
    setNotice(`Welcome${session.user.name ? `, ${session.user.name.split(' ')[0]}` : ''}!`);
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    const data = new FormData(event.currentTarget);
    const payload: Record<string, string> = {
      email: String(data.get('email') ?? ''),
      password: String(data.get('password') ?? ''),
    };
    if (authMode === 'register') payload.name = String(data.get('name') ?? '');
    try {
      const session = await api<AuthResponse>(`/auth/${authMode}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSession(session);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign in failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function loginAsDemo() {
    setAuthError('');
    setAuthBusy(true);
    try {
      const session = await api<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: 'admin@eventhub.com',
          password: 'Admin@123',
        }),
      });
      setSession(session);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Demo login failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function bookTickets(eventId: number) {
    const tickets = ticketCounts[eventId] ?? 1;
    try {
      await api<Booking>(`/events/${eventId}/book`, {
        method: 'POST',
        body: JSON.stringify({ tickets }),
      });
      setBookingEventId(null);
      setNotice('You’re all set — your tickets are confirmed.');
      await Promise.all([loadEvents(), loadBookings()]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Booking failed.');
    }
  }

  async function cancelBooking(bookingId: number) {
    try {
      await api<Booking>(`/bookings/${bookingId}/cancel`, { method: 'POST' });
      setNotice('Your booking was cancelled.');
      await Promise.all([loadEvents(), loadBookings()]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Cancellation failed.');
    }
  }

  async function submitEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAdmin) return;
    setEventError('');
    const data = new FormData(event.currentTarget);
    const payload: Record<string, string | number> = {
      eventCode: String(data.get('eventCode') ?? ''),
      name: String(data.get('name') ?? ''),
      venue: String(data.get('venue') ?? ''),
      category: String(data.get('category') ?? ''),
      startsAt: new Date(String(data.get('startsAt'))).toISOString(),
      ticketPrice: Number(data.get('ticketPrice')),
      seatsAvailable: Number(data.get('seatsAvailable')),
    };
    try {
      if (eventModal === 'new') {
        await api<EventItem>('/events', { method: 'POST', body: JSON.stringify(payload) });
        setNotice('Your event is live.');
      } else if (eventModal) {
        await api<EventItem>(`/events/${eventModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice('Event details updated.');
      }
      setEventModal(null);
      await loadEvents();
    } catch (error) {
      setEventError(error instanceof Error ? error.message : 'Could not save your event.');
    }
  }

  async function deleteEvent(eventId: number) {
    if (!window.confirm('Delete this event? This cannot be undone.')) return;
    try {
      await api<void>(`/events/${eventId}`, { method: 'DELETE' });
      setNotice('Event removed.');
      await loadEvents();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not delete the event.');
    }
  }

  async function addSeats(eventId: number) {
    const seats = Number(window.prompt('How many seats would you like to add?'));
    if (!Number.isInteger(seats) || seats < 1) return;
    try {
      await api<EventItem>(`/events/${eventId}/add-seats`, {
        method: 'POST',
        body: JSON.stringify({ seats }),
      });
      setNotice(`${seats} seats added.`);
      await loadEvents();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not add seats.');
    }
  }

  function logout() {
    localStorage.removeItem('eventhub_token');
    localStorage.removeItem('eventhub_user');
    setUser(null);
    setPage('events');
    setMenuOpen(false);
    setNotice('You’ve been signed out.');
  }

  function goTo(next: typeof page) {
    setPage(next);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBookClick(eventId: number) {
    if (!user) {
      setAuthMode('login');
      return;
    }
    setBookingEventId(bookingEventId === eventId ? null : eventId);
  }

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 border-b border-ink/[0.07] bg-canvas/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[76px] max-w-[1340px] items-center justify-between px-5 sm:px-8">
          <button className="flex items-center gap-2.5" onClick={() => goTo('events')} aria-label="EventHub home">
            <span className="grid h-10 w-10 place-items-center rounded-[14px] bg-ink text-lime">
              <Ticket size={21} strokeWidth={2.2} />
            </span>
            <span className="font-display text-[25px] tracking-[-0.7px]">eventhub<span className="text-leaf">.</span></span>
          </button>

          <nav className="hidden items-center gap-8 md:flex">
            <button onClick={() => goTo('events')} className={`nav-link ${page === 'events' ? 'nav-active' : ''}`}>Discover</button>
            {user && (
              <button onClick={() => goTo('bookings')} className={`nav-link ${page === 'bookings' ? 'nav-active' : ''}`}>My tickets</button>
            )}
            {isAdmin && (
              <button onClick={() => goTo('manage')} className={`nav-link ${page === 'manage' ? 'nav-active' : ''}`}>Manage events</button>
            )}
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setMenuOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-full border border-ink/10 bg-white py-1.5 pl-1.5 pr-3 transition hover:border-leaf/40"
                  aria-expanded={menuOpen}
                >
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-lime text-sm font-bold text-ink">
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden max-w-[120px] truncate text-sm font-semibold sm:block">{user.name.split(' ')[0]}</span>
                  <ChevronDown size={15} className="text-muted" />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 top-12 z-40 w-48 rounded-2xl border border-ink/10 bg-white p-2 shadow-card">
                    <button className="menu-item" onClick={() => goTo('bookings')}><TicketCheck size={16} /> My tickets</button>
                    {isAdmin && <button className="menu-item" onClick={() => goTo('manage')}><ShieldCheck size={16} /> Manage events</button>}
                    <button className="menu-item text-red-600" onClick={logout}>Sign out</button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button onClick={() => setAuthMode('login')} className="hidden px-3 py-2 text-sm font-semibold text-ink/80 transition hover:text-leaf sm:block">Log in</button>
                <button onClick={() => setAuthMode('register')} className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-leaf">Get started</button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {page === 'events' && (
          <>
            <section className="mx-auto max-w-[1340px] px-5 pb-10 pt-10 sm:px-8 sm:pt-14">
              <div className="relative overflow-hidden rounded-[30px] bg-[#e7eddf] px-6 py-10 sm:px-12 sm:py-14 lg:px-[72px]">
                <div className="pointer-events-none absolute -right-20 -top-32 h-[440px] w-[440px] rounded-full border border-leaf/10" />
                <div className="pointer-events-none absolute -right-10 -top-20 h-[350px] w-[350px] rounded-full border border-leaf/10" />
                <div className="relative z-10 max-w-[690px]">
                  <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 text-xs font-semibold tracking-wide text-leaf">
                    <Sparkles size={14} /> GOOD PLANS, RIGHT THIS WAY
                  </div>
                  <h1 className="max-w-[620px] font-display text-[48px] leading-[1.04] tracking-[-1.4px] text-ink sm:text-[64px]">
                    Find your next <span className="text-leaf">favorite</span> night out.
                  </h1>
                  <p className="mt-5 max-w-[460px] text-base leading-7 text-ink/65 sm:text-[17px]">
                    The best stories happen out there. Find a show, bring your people, and make a night of it.
                  </p>
                  <div className="mt-8 flex flex-wrap items-center gap-3 text-sm font-medium text-ink/65">
                    <span className="flex items-center gap-1.5"><Check size={15} className="text-leaf" /> Real-time availability</span>
                    <span className="hidden h-1 w-1 rounded-full bg-ink/30 sm:block" />
                    <span className="flex items-center gap-1.5"><Check size={15} className="text-leaf" /> Easy cancellation</span>
                  </div>
                </div>
                {featuredEvent && (
                  <div className="absolute bottom-5 right-8 hidden w-[285px] rotate-[5deg] rounded-[26px] bg-white p-3 shadow-[0_26px_70px_rgba(27,54,39,0.17)] lg:block">
                    <div className={`event-art ${categoryColor(featuredEvent.category)} flex h-[150px] items-end rounded-[19px] p-5 text-white`}>
                      <div className="absolute left-5 top-5 rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[1.4px] backdrop-blur-sm">On the radar</div>
                      <Disc3 size={80} className="absolute right-6 top-8 rotate-12 text-white/30" />
                      <div className="relative">
                        <div className="text-xs font-medium text-white/75">{eventDate(featuredEvent.startsAt, { month: 'short', day: 'numeric' })}</div>
                        <div className="mt-1 font-display text-xl">{featuredEvent.name}</div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between px-2 pb-1 pt-3">
                      <span className="truncate text-sm font-semibold">{featuredEvent.venue}</span>
                      <span className="ml-3 text-sm font-bold text-leaf">{money(featuredEvent.ticketPrice)}</span>
                    </div>
                  </div>
                )}
                <div className="absolute bottom-8 right-[365px] hidden rotate-[-12deg] text-coral lg:block">
                  <ArrowDownRight size={42} strokeWidth={1.3} />
                </div>
              </div>
            </section>

            <section id="events" className="mx-auto max-w-[1340px] px-5 pb-20 sm:px-8">
              <div className="mb-7 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[2px] text-leaf">A little something for everyone</div>
                  <h2 className="mt-2 font-display text-[34px] tracking-[-0.8px] sm:text-[40px]">Happening near you</h2>
                </div>
                <div className="flex w-full max-w-[530px] items-center gap-2 rounded-2xl border border-ink/10 bg-white p-2 pl-4 shadow-sm focus-within:border-leaf/50 lg:w-[530px]">
                  <Search size={19} className="shrink-0 text-muted" />
                  <input
                    value={searchText}
                    onChange={(event) => setSearchText(event.target.value)}
                    onKeyDown={(event) => event.key === 'Enter' && void loadEvents()}
                    className="min-w-0 flex-1 border-0 bg-transparent py-2 text-sm outline-none placeholder:text-muted/70"
                    placeholder="Search events, artists, or venues"
                    aria-label="Search events"
                  />
                  <button
                    className="rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-leaf"
                    onClick={() => void loadEvents()}
                  >Search</button>
                </div>
              </div>

              <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {categories.map((item) => (
                    <button
                      key={item}
                      onClick={() => setCategory(item)}
                      className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                        category === item ? 'bg-ink text-white' : 'bg-white text-ink/65 hover:bg-lime/50'
                      }`}
                    >{item}</button>
                  ))}
                </div>
                <button
                  onClick={() => setShowFilters((visible) => !visible)}
                  className="flex items-center gap-2 self-start rounded-full border border-ink/10 bg-white px-4 py-2 text-sm font-semibold text-ink/70 transition hover:border-leaf/40 sm:self-auto"
                >
                  <span className="text-leaf"><Search size={15} /></span> More filters
                  <ChevronDown size={14} className={`transition ${showFilters ? 'rotate-180' : ''}`} />
                </button>
              </div>
              {showFilters && (
                <div className="mb-6 grid gap-3 rounded-2xl border border-ink/10 bg-white p-4 sm:grid-cols-3">
                  <label className="filter-field"><span>From</span><input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></label>
                  <label className="filter-field"><span>Through</span><input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></label>
                  <label className="filter-field"><span>Maximum ticket price</span><input type="number" min="0" placeholder="Any price" value={priceMax} onChange={(e) => setPriceMax(e.target.value)} /></label>
                </div>
              )}

              <div className="mb-5 flex items-center justify-between">
                <p className="text-sm text-muted">{loading ? 'Finding your next favorite…' : `${events.length} ${events.length === 1 ? 'event' : 'events'} to look forward to`}</p>
                {isAdmin && (
                  <button onClick={() => setEventModal('new')} className="flex items-center gap-2 rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink transition hover:bg-[#cbe76a]">
                    <Plus size={16} /> Add event
                  </button>
                )}
              </div>

              {loading ? (
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {[0, 1, 2].map((item) => <div key={item} className="h-[370px] animate-pulse rounded-[25px] bg-ink/[0.06]" />)}
                </div>
              ) : events.length ? (
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {events.map((event) => (
                    <EventCard
                      key={event.id}
                      event={event}
                      admin={isAdmin}
                      bookingOpen={bookingEventId === event.id}
                      ticketCount={ticketCounts[event.id] ?? 1}
                      onBook={() => handleBookClick(event.id)}
                      onTicketCount={(value) => setTicketCounts((counts) => ({ ...counts, [event.id]: value }))}
                      onConfirm={() => void bookTickets(event.id)}
                      onEdit={() => setEventModal(event)}
                      onDelete={() => void deleteEvent(event.id)}
                      onAddSeats={() => void addSeats(event.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-[26px] border border-dashed border-ink/15 bg-white px-6 py-16 text-center">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-lime/50 text-leaf"><CalendarDays size={25} /></div>
                  <h3 className="mt-5 font-display text-2xl">No events match just yet</h3>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted">Try another search or loosen up those filters. Something good will turn up.</p>
                  <button onClick={() => { setSearchText(''); setCategory('All events'); setPriceMax(''); setDateFrom(''); setDateTo(''); }} className="mt-5 text-sm font-bold text-leaf hover:underline">Clear filters</button>
                </div>
              )}
            </section>
          </>
        )}

        {page === 'bookings' && (
          <section className="mx-auto min-h-[calc(100vh-76px)] max-w-[1080px] px-5 pb-20 pt-10 sm:px-8 sm:pt-14">
            <button className="mb-7 flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink" onClick={() => goTo('events')}><ArrowLeft size={16} /> Back to discover</button>
            <div className="rounded-[28px] bg-[#e7eddf] px-7 py-9 sm:px-11">
              <div className="text-xs font-bold uppercase tracking-[2px] text-leaf">Your plans, all in one place</div>
              <h1 className="mt-2 font-display text-[42px] tracking-[-1px]">My tickets<span className="text-leaf">.</span></h1>
              <p className="mt-2 text-sm text-ink/65">The nights you’ve got to look forward to.</p>
            </div>
            <div className="mt-8 space-y-4">
              {bookings.length ? bookings.map((booking) => {
                const canCancel = booking.status === 'confirmed' && Date.parse(booking.startsAt) > Date.now();
                return (
                  <div key={booking.id} className="grid gap-4 rounded-[22px] border border-ink/[0.08] bg-white p-5 shadow-sm sm:grid-cols-[1fr_auto] sm:items-center sm:p-6">
                    <div className="flex items-start gap-4">
                      <div className={`event-art ${categoryColor(booking.category)} grid h-[62px] w-[62px] shrink-0 place-items-center rounded-[17px] text-white`}><TicketCheck size={25} /></div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-xl">{booking.eventName}</h2>
                          <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${booking.status === 'confirmed' ? 'bg-lime/50 text-leaf' : 'bg-ink/5 text-muted'}`}>{booking.status}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                          <span className="flex items-center gap-1.5"><CalendarDays size={13} /> {eventDate(booking.startsAt, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
                          <span className="flex items-center gap-1.5"><MapPin size={13} /> {booking.venue}</span>
                        </div>
                        <p className="mt-2 text-xs font-medium text-ink/60">{booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'} · {money(booking.totalPrice)} total</p>
                      </div>
                    </div>
                    {canCancel && (
                      <button onClick={() => void cancelBooking(booking.id)} className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink/70 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600">Cancel booking</button>
                    )}
                  </div>
                );
              }) : (
                <div className="rounded-[24px] border border-ink/[0.08] bg-white py-16 text-center">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-lime/50 text-leaf"><Ticket size={24} /></div>
                  <h3 className="mt-5 font-display text-2xl">Your next story starts here</h3>
                  <p className="mt-2 text-sm text-muted">You haven’t booked any tickets yet.</p>
                  <button onClick={() => goTo('events')} className="mt-5 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-leaf">Explore events</button>
                </div>
              )}
            </div>
          </section>
        )}

        {page === 'manage' && isAdmin && (
          <section className="mx-auto min-h-[calc(100vh-76px)] max-w-[1080px] px-5 pb-20 pt-10 sm:px-8 sm:pt-14">
            <button className="mb-7 flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink" onClick={() => goTo('events')}><ArrowLeft size={16} /> Back to discover</button>
            <div className="flex flex-col justify-between gap-5 rounded-[28px] bg-[#e7eddf] px-7 py-9 sm:flex-row sm:items-end sm:px-11">
              <div>
                <div className="text-xs font-bold uppercase tracking-[2px] text-leaf">Behind the scenes</div>
                <h1 className="mt-2 font-display text-[42px] tracking-[-1px]">Your events<span className="text-leaf">.</span></h1>
                <p className="mt-2 text-sm text-ink/65">Add a new date, update the details, or make room for more.</p>
              </div>
              <button onClick={() => setEventModal('new')} className="flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-bold text-white transition hover:bg-leaf"><Plus size={17} /> Create event</button>
            </div>
            <div className="mt-8 space-y-3">
              {events.map((event) => (
                <div key={event.id} className="flex flex-col gap-4 rounded-[20px] border border-ink/[0.08] bg-white p-5 sm:flex-row sm:items-center">
                  <div className={`event-art ${categoryColor(event.category)} grid h-14 w-14 shrink-0 place-items-center rounded-[16px] text-white`}><Ticket size={22} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-xl">{event.name}</div>
                    <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
                      <span>{eventDate(event.startsAt, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                      <span>{event.venue}</span>
                      <span>{event.seatsAvailable} seats left</span>
                      <span>{money(event.ticketPrice)}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => void addSeats(event.id)} className="rounded-full border border-ink/10 px-3 py-2 text-xs font-semibold hover:border-leaf/40 hover:text-leaf">Add seats</button>
                    <button onClick={() => setEventModal(event)} className="rounded-full border border-ink/10 px-3 py-2 text-xs font-semibold hover:border-leaf/40 hover:text-leaf">Edit</button>
                    <button onClick={() => void deleteEvent(event.id)} className="rounded-full border border-red-100 px-3 py-2 text-xs font-semibold text-red-500 hover:bg-red-50">Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-ink/[0.07] bg-white/60">
        <div className="mx-auto flex max-w-[1340px] flex-col gap-4 px-5 py-7 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center gap-2 font-semibold text-ink"><Ticket size={16} className="text-leaf" /> eventhub<span className="-ml-2 text-leaf">.</span> <span className="font-normal text-muted">Good things happen together.</span></div>
          <span>Made for memories, not maybes. © {new Date().getFullYear()} EventHub</span>
        </div>
      </footer>

      {notice && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-medium text-white shadow-xl">
          <Check size={16} className="text-lime" /> {notice}
        </div>
      )}

      {authMode && (
        <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" onMouseDown={(event) => event.target === event.currentTarget && setAuthMode(null)}>
          <div className="relative w-full max-w-[440px] rounded-[28px] bg-white p-7 shadow-2xl sm:p-9">
            <button onClick={() => setAuthMode(null)} className="absolute right-5 top-5 grid h-9 w-9 place-items-center rounded-full bg-ink/[0.04] text-muted hover:bg-ink/10" aria-label="Close dialog"><X size={18} /></button>
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-lime/60 text-leaf"><Ticket size={23} /></div>
            <h2 className="mt-5 font-display text-[32px]">{authMode === 'login' ? 'Good to see you.' : 'Make yourself at home.'}</h2>
            <p className="mt-1 text-sm text-muted">{authMode === 'login' ? 'Log in to find your tickets and make new plans.' : 'Create an account and your next great night is one click away.'}</p>
            <form onSubmit={(event) => void submitAuth(event)} className="mt-6 space-y-4">
              {authMode === 'register' && <label className="form-field"><span>Your name</span><input name="name" autoComplete="name" minLength={2} placeholder="Jamie Parker" required /></label>}
              <label className="form-field"><span>Email address</span><input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label>
              <label className="form-field"><span>Password</span><input name="password" type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} minLength={8} placeholder="At least 8 characters" required /></label>
              {authError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{authError}</p>}
              <button disabled={authBusy} className="flex w-full items-center justify-center gap-2 rounded-full bg-ink py-3 text-sm font-bold text-white transition hover:bg-leaf disabled:opacity-60">
                {authBusy ? 'One moment…' : authMode === 'login' ? 'Log in' : 'Create my account'} <ArrowRight size={16} />
              </button>
            </form>
            {authMode === 'login' && (
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void loginAsDemo()}
                className="mt-3 w-full rounded-full border border-leaf/25 bg-lime/35 py-3 text-sm font-bold text-leaf transition hover:bg-lime/60 disabled:opacity-60"
              >
                Use demo admin login
              </button>
            )}
            <p className="mt-5 text-center text-sm text-muted">
              {authMode === 'login' ? 'New to EventHub?' : 'Already have an account?'}{' '}
              <button onClick={() => { setAuthError(''); setAuthMode(authMode === 'login' ? 'register' : 'login'); }} className="font-bold text-leaf hover:underline">
                {authMode === 'login' ? 'Create an account' : 'Log in'}
              </button>
            </p>
          </div>
        </div>
      )}

      {eventModal && isAdmin && (
        <EventModal
          event={eventModal === 'new' ? null : eventModal}
          error={eventError}
          onClose={() => { setEventModal(null); setEventError(''); }}
          onSubmit={(event) => void submitEvent(event)}
        />
      )}
    </div>
  );
}

function EventCard({
  event,
  admin,
  bookingOpen,
  ticketCount,
  onBook,
  onTicketCount,
  onConfirm,
  onEdit,
  onDelete,
  onAddSeats,
}: {
  event: EventItem;
  admin: boolean;
  bookingOpen: boolean;
  ticketCount: number;
  onBook: () => void;
  onTicketCount: (value: number) => void;
  onConfirm: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddSeats: () => void;
}) {
  const eventStarted = Date.parse(event.startsAt) <= Date.now();
  const soldOut = event.seatsAvailable < 1;
  const category = categoryColor(event.category);

  return (
    <article className="group overflow-hidden rounded-[25px] border border-ink/[0.07] bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-card">
      <div className={`event-art ${category} relative h-[190px] p-5 text-white sm:h-[205px]`}>
        <div className="absolute left-5 top-5 rounded-full bg-white/20 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[1.5px] backdrop-blur-md">{event.category}</div>
        <div className="absolute right-5 top-5 grid h-10 w-10 place-items-center rounded-full bg-white/20 backdrop-blur-md"><Sparkles size={17} /></div>
        {category === 'concert' && <Disc3 size={120} className="absolute -right-2 top-7 rotate-12 text-white/30 transition duration-500 group-hover:rotate-45" />}
        {category === 'conference' && <CircleUserRound size={115} className="absolute -right-1 top-8 text-white/25 transition duration-500 group-hover:scale-105" />}
        {category === 'sports' && <ArrowDownRight size={120} className="absolute -right-1 top-6 rotate-[-30deg] text-white/25 transition duration-500 group-hover:rotate-[-10deg]" />}
        {category === 'theatre' && <Sparkles size={112} className="absolute -right-1 top-8 rotate-12 text-white/25 transition duration-500 group-hover:rotate-45" />}
        {category === 'other' && <Ticket size={112} className="absolute -right-1 top-8 rotate-12 text-white/25 transition duration-500 group-hover:rotate-0" />}
        <div className="absolute bottom-5 left-5">
          <div className="text-sm font-semibold text-white/80">{eventDate(event.startsAt, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <div className="mt-0.5 font-display text-[25px] leading-tight">{eventDate(event.startsAt, { hour: 'numeric', minute: '2-digit' })}</div>
        </div>
        <div className="absolute bottom-5 right-5 rounded-2xl bg-white/15 px-3 py-2 text-center backdrop-blur-md">
          <div className="text-[9px] font-bold uppercase tracking-[1px] text-white/70">From</div>
          <div className="text-lg font-bold">{money(event.ticketPrice)}</div>
        </div>
      </div>
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="font-display text-[22px] leading-tight tracking-[-0.2px]">{event.name}</h3>
            <div className="mt-2 flex items-center gap-1.5 text-sm text-muted"><MapPin size={15} className="shrink-0 text-leaf" /><span className="truncate">{event.venue}</span></div>
          </div>
          <span className="rounded-lg bg-canvas px-2 py-1 text-[10px] font-bold tracking-wide text-muted">{event.eventCode}</span>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-ink/[0.07] pt-4">
          <span className={`flex items-center gap-1.5 text-xs font-medium ${soldOut ? 'text-red-500' : 'text-muted'}`}><Ticket size={14} /> {soldOut ? 'Sold out' : `${event.seatsAvailable} spots left`}</span>
          <button
            disabled={soldOut || eventStarted}
            onClick={onBook}
            className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-white transition hover:bg-leaf disabled:bg-ink/10 disabled:text-muted"
          >
            {eventStarted ? 'Event started' : soldOut ? 'Sold out' : 'Get tickets'} <ArrowRight size={13} />
          </button>
        </div>
        {admin && (
          <div className="mt-3 flex gap-2 border-t border-ink/[0.07] pt-3">
            <button onClick={onEdit} className="text-xs font-semibold text-leaf hover:underline">Edit event</button>
            <button onClick={onAddSeats} className="text-xs font-semibold text-leaf hover:underline">Add seats</button>
            <button onClick={onDelete} className="text-xs font-semibold text-red-500 hover:underline">Delete</button>
          </div>
        )}
        {bookingOpen && (
          <div className="mt-4 rounded-2xl bg-canvas p-4">
            <div className="flex items-center justify-between">
              <div><div className="text-sm font-bold">How many tickets?</div><div className="mt-0.5 text-xs text-muted">{money(event.ticketPrice)} per ticket</div></div>
              <div className="flex items-center gap-3 rounded-full border border-ink/10 bg-white p-1">
                <button disabled={ticketCount <= 1} onClick={() => onTicketCount(Math.max(1, ticketCount - 1))} className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-canvas disabled:opacity-30" aria-label="Remove one ticket"><Minus size={13} /></button>
                <span className="w-4 text-center text-sm font-bold">{ticketCount}</span>
                <button disabled={ticketCount >= event.seatsAvailable} onClick={() => onTicketCount(Math.min(event.seatsAvailable, ticketCount + 1))} className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-canvas disabled:opacity-30" aria-label="Add one ticket"><Plus size={13} /></button>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-ink/10 pt-3">
              <span className="text-xs text-muted">Total <strong className="ml-1 text-ink">{money(event.ticketPrice * ticketCount)}</strong></span>
              <button onClick={onConfirm} className="rounded-full bg-leaf px-4 py-2 text-xs font-bold text-white transition hover:bg-ink">Confirm booking</button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function EventModal({
  event,
  error,
  onClose,
  onSubmit,
}: {
  event: EventItem | null;
  error: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const startsAt = event ? new Date(event.startsAt) : new Date(Date.now() + 86_400_000);
  const localStart = new Date(startsAt.getTime() - startsAt.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4" onMouseDown={(click) => click.target === click.currentTarget && onClose()}>
      <div className="my-auto w-full max-w-[580px] rounded-[28px] bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs font-bold uppercase tracking-[1.7px] text-leaf">Event details</div>
            <h2 className="mt-1 font-display text-[30px]">{event ? 'A quick little update' : 'Put it on the calendar'}</h2>
            <p className="mt-1 text-sm text-muted">The details your guests will use to find their way in.</p>
          </div>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-ink/[0.04] text-muted hover:bg-ink/10" aria-label="Close dialog"><X size={18} /></button>
        </div>
        <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
          <label className="form-field"><span>Event code</span><input name="eventCode" defaultValue={event?.eventCode ?? ''} placeholder="NIGHT-001" required /></label>
          <label className="form-field"><span>Category</span><select name="category" defaultValue={event?.category ?? 'concert'}><option value="concert">Concert</option><option value="conference">Conference</option><option value="sports">Sports</option><option value="theatre">Theatre</option><option value="other">Other</option></select></label>
          <label className="form-field sm:col-span-2"><span>Event name</span><input name="name" defaultValue={event?.name ?? ''} placeholder="Midnight in the Garden" required /></label>
          <label className="form-field sm:col-span-2"><span>Venue</span><input name="venue" defaultValue={event?.venue ?? ''} placeholder="The Glasshouse, Brooklyn" required /></label>
          <label className="form-field"><span>Date and time</span><input name="startsAt" type="datetime-local" defaultValue={localStart} required /></label>
          <label className="form-field"><span>Ticket price (USD)</span><input name="ticketPrice" type="number" min="0" step="0.01" defaultValue={event?.ticketPrice ?? ''} placeholder="48" required /></label>
          <label className="form-field"><span>Seats available</span><input name="seatsAvailable" type="number" min="0" step="1" defaultValue={event?.seatsAvailable ?? ''} placeholder="120" required /></label>
          {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600 sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
            <button type="button" onClick={onClose} className="rounded-full px-5 py-2.5 text-sm font-semibold text-muted hover:bg-canvas">Not now</button>
            <button className="rounded-full bg-ink px-6 py-2.5 text-sm font-bold text-white transition hover:bg-leaf">{event ? 'Save changes' : 'Publish event'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default App;
