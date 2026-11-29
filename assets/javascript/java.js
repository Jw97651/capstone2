
"use strict";

const SUPABASE_URL = "https://vabwtyhxyyzlhjmmfrlg.supabase.co";
const SUPABASE_KEY = "sb_publishable_Xo5SwvGY5UUEukirRrbk7w_hlUi1Wi-";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const API_URL = `${SUPABASE_URL}/functions/v1/dynamic-handler`;
const IMAGE_URL = "https://image.tmdb.org/t/p/w500";
const STORAGE_KEY = "movievault_tmdb_v1";
const SITE_URL = "https://jw97651.github.io/capstone2/";

const movieGrid = document.getElementById("movieGrid");
const statusMessage = document.getElementById("statusMessage");
const sectionTitle = document.getElementById("sectionTitle");
const resultsCount = document.getElementById("resultsCount");
const movieDialog = document.getElementById("movieDialog");
const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const settingsDialog = document.getElementById("settingsDialog");
const apiKeyForm = document.getElementById("apiKeyForm");
const apiKeyInput = document.getElementById("apiKeyInput");
const apiStatus = document.getElementById("apiStatus");
const loadMoreButton = document.getElementById("loadMoreButton");
const discoverFilters = document.getElementById("discoverFilters");

const accountButton = document.getElementById("accountButton");
const accountDialog = document.getElementById("accountDialog");
const authForm = document.getElementById("authForm");
const emailInput = document.getElementById("emailInput");
const passwordInput = document.getElementById("passwordInput");
const loginButton = document.getElementById("loginButton");
const registerButton = document.getElementById("registerButton");
const logoutButton = document.getElementById("logoutButton");
const authStatus = document.getElementById("authStatus");
const accountEmail = document.getElementById("accountEmail");
const loggedOutSection = document.getElementById("loggedOutSection");
const loggedInSection = document.getElementById("loggedInSection");

let tmdbConnected = false;
let movies = [];
let genres = {};
let currentView = "discover";
let currentFilter = "popular";
let currentQuery = "";
let selectedMovie = null;
let currentPage = 0;
let totalPages = 1;
let totalResults = 0;
let searchNumber = 0;
let isLoading = false;
let activeRequest = null;

let currentUser = null;
let authReady = false;
let authBusy = false;
let libraryLoading = false;
let libraryReady = false;
let recordSaving = false;
let libraryVersion = 0;

const filterTitles = {
  popular: "Popular Movies",
  top_rated: "Top Rated Movies",
  now_playing: "Now Playing",
  upcoming: "Upcoming Movies"
};

function loadLibrary() {
  try {
    const data = JSON.parse(
      localStorage.getItem(STORAGE_KEY)
    );

    return data && typeof data === "object"
      && !Array.isArray(data)
      ? data
      : {};

  } catch {
    return {};
  }
}

let library = {};

function saveLibrary() {
  if (currentUser || !authReady) {
    return;
  }

  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(library)
    );

  } catch {
    statusMessage.textContent =
      "Browser storage is unavailable. Changes may not be saved.";
  }
}

function updateAccountInterface() {
  const loggedIn = Boolean(currentUser);

  loggedOutSection.hidden = loggedIn;
  loggedInSection.hidden = !loggedIn;

  loggedOutSection.style.display =
    loggedIn ? "none" : "";

  loggedInSection.style.display =
    loggedIn ? "" : "none";

  accountEmail.textContent =
    loggedIn ? currentUser.email || "" : "";

  accountButton.textContent =
    loggedIn ? "My Account" : "Account";

  loginButton.disabled = authBusy || !authReady;
  registerButton.disabled = authBusy || !authReady;
  logoutButton.disabled = authBusy || recordSaving;
}

function updateLibraryControls() {
  const disabled =
    !authReady ||
    !libraryReady ||
    libraryLoading ||
    recordSaving ||
    authBusy;

  document.getElementById("watchlistButton").disabled =
    disabled;

  document.getElementById("watchedButton").disabled =
    disabled;

  document.getElementById("ratingInput").disabled =
    disabled;

  logoutButton.disabled = authBusy || recordSaving;
}

function refreshLibraryInterface() {
  updateStats();
  updateMovieDetails();
  updateLibraryControls();

  if (!isLoading || currentView !== "discover") {
    renderMovies();
  }
}

function setAuthBusy(value) {
  authBusy = value;
  updateAccountInterface();
  updateLibraryControls();
}

function normalizeDatabaseMovie(row) {
  return {
    id: String(row.movie_id),
    title: row.title,
    year: row.year || "Unknown year",
    genre: row.genre || "Movie",
    description: row.description || "",
    poster: row.poster || "",
    tmdbRating: Number(row.tmdb_rating) || 0,
    voteCount: Number(row.vote_count) || 0,
    url: `https://www.themoviedb.org/movie/${row.movie_id}`,
    watchlist: Boolean(row.watchlist),
    watched: Boolean(row.watched),
    rating: Number(row.rating) || 0
  };
}

async function loadDatabaseLibrary() {
  if (!currentUser) {
    return;
  }

  const userId = currentUser.id;
  const version = ++libraryVersion;

  libraryLoading = true;
  libraryReady = false;

  updateLibraryControls();

  try {
    const records = {};
    const pageSize = 500;
    let offset = 0;

    while (true) {
      const { data, error } = await supabaseClient
        .from("movie_library")
        .select("*")
        .eq("user_id", userId)
        .order("id", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw error;
      }

      if (
        version !== libraryVersion ||
        currentUser?.id !== userId
      ) {
        return;
      }

      for (const row of data || []) {
        const movie = normalizeDatabaseMovie(row);
        records[movie.id] = movie;
      }

      if (!data || data.length < pageSize) {
        break;
      }

      offset += pageSize;
    }

    if (
      version !== libraryVersion ||
      currentUser?.id !== userId
    ) {
      return;
    }

    library = records;
    libraryReady = true;

    authStatus.textContent =
      "Your movie collection is synchronized.";

  } catch (error) {
    if (version !== libraryVersion) {
      return;
    }

    library = {};
    libraryReady = false;

    statusMessage.textContent =
      "Unable to load your movie collection. Please refresh and try again.";

    authStatus.textContent =
      "Unable to synchronize your movie collection.";

    console.error("Database error:", error.message);

  } finally {
    if (version === libraryVersion) {
      libraryLoading = false;
      refreshLibraryInterface();
    }
  }
}

function applySession(session) {
  const nextUser = session?.user || null;

  const changed =
    !authReady ||
    currentUser?.id !== nextUser?.id;

  currentUser = nextUser;
  authReady = true;

  if (!changed) {
    updateAccountInterface();
    updateLibraryControls();
    return;
  }

  libraryVersion++;
  libraryLoading = Boolean(currentUser);
  libraryReady = !currentUser;
  recordSaving = false;

  if (movieDialog.open) {
    movieDialog.close();
  }

  selectedMovie = null;

  library = currentUser
    ? {}
    : loadLibrary();

  updateAccountInterface();
  refreshLibraryInterface();

  if (currentUser) {
    const userId = currentUser.id;

    authStatus.textContent =
      "Loading your movie collection...";

    setTimeout(() => {
      if (currentUser?.id === userId) {
        loadDatabaseLibrary();
      }
    }, 0);
  }
}

async function initializeAuthentication() {
  supabaseClient.auth.onAuthStateChange(
    (event, session) => {
      applySession(session);
    }
  );

  try {
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) {
      throw error;
    }

    if (!authReady) {
      applySession(data.session);
    }

  } catch (error) {
    authStatus.textContent =
      "Unable to initialize authentication. Please refresh.";

    console.error("Authentication error:", error.message);
  }
}

async function registerAccount() {
  if (authBusy || !authReady) {
    return;
  }

  if (!authForm.reportValidity()) {
    return;
  }

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (password.length < 8) {
    authStatus.textContent =
      "Your password must contain at least 8 characters.";
    return;
  }

  setAuthBusy(true);

  authStatus.textContent =
    "Creating your account...";

  try {
    const { data, error } =
      await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: SITE_URL
        }
      });

    if (error) {
      throw error;
    }

    passwordInput.value = "";

    if (data.session) {
      applySession(data.session);

      authStatus.textContent =
        "Your account has been created.";

    } else {
      authStatus.textContent =
        "Check your email for a confirmation link if registration was successful.";
    }

  } catch (error) {
    authStatus.textContent =
      error.message || "Unable to create your account.";

  } finally {
    setAuthBusy(false);
  }
}

async function loginAccount(event) {
  event.preventDefault();

  if (authBusy || !authReady) {
    return;
  }

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  setAuthBusy(true);

  authStatus.textContent =
    "Logging in...";

  try {
    const { data, error } =
      await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

    if (error) {
      throw error;
    }

    passwordInput.value = "";

    applySession(data.session);

    authStatus.textContent =
      "Successfully logged in.";

  } catch (error) {
    authStatus.textContent =
      error.message || "Unable to log in.";

  } finally {
    setAuthBusy(false);
  }
}

async function logoutAccount() {
  if (authBusy || recordSaving) {
    return;
  }

  setAuthBusy(true);

  authStatus.textContent =
    "Logging out...";

  try {
    const { error } =
      await supabaseClient.auth.signOut({
        scope: "local"
      });

    if (error) {
      throw error;
    }

    applySession(null);

    passwordInput.value = "";
    emailInput.value = "";

    authStatus.textContent =
      "Successfully logged out.";

  } catch (error) {
    authStatus.textContent =
      error.message || "Unable to log out.";

  } finally {
    setAuthBusy(false);
  }
}

function tmdbRequest(endpoint, parameters = {}) {
  return $.ajax({
    url: API_URL,
    method: "POST",
    dataType: "json",
    contentType: "application/json",
    headers: {
      apikey: SUPABASE_KEY
    },
    timeout: 15000,
    data: JSON.stringify({
      endpoint,
      parameters
    })
  });
}

function getErrorMessage(error) {
  if (error.status === 401) {
    return "Movie service authorization failed. Please try again later.";
  }

  if (error.status === 429) {
    return "Too many requests. Please try again shortly.";
  }

  if (error.status === 0) {
    return "Unable to connect to TMDB. Check your internet connection.";
  }

  return "Unable to retrieve movies. Please try again.";
}

function cancelMovieRequest() {
  searchNumber++;

  if (activeRequest) {
    activeRequest.abort();
    activeRequest = null;
  }

  isLoading = false;
  loadMoreButton.disabled = false;
}

async function connectApi() {
  apiStatus.textContent = "Connecting to TMDB...";

  try {
    const data = await tmdbRequest("/genre/movie/list");

    genres = {};

    for (const genre of data.genres || []) {
      genres[genre.id] = genre.name;
    }

    tmdbConnected = true;

    apiStatus.textContent =
      "Successfully connected to TMDB.";

    return true;

  } catch (error) {
    tmdbConnected = false;

    apiStatus.textContent = getErrorMessage(error);

    return false;
  }
}

function getRecord(movie) {
  return library[movie.id]
    ? { ...library[movie.id] }
    : {
      ...movie,
      watchlist: false,
      watched: false,
      rating: 0
    };
}

async function saveRecord(record) {
  if (
    !authReady ||
    !libraryReady ||
    libraryLoading ||
    recordSaving ||
    authBusy
  ) {
    updateMovieDetails();
    return;
  }

  const removeRecord =
    !record.watchlist &&
    !record.watched &&
    !record.rating;

  if (!currentUser) {
    if (removeRecord) {
      delete library[record.id];
    } else {
      library[record.id] = record;
    }

    saveLibrary();
    refreshLibraryInterface();
    return;
  }

  const userId = currentUser.id;
  const version = libraryVersion;

  recordSaving = true;
  updateLibraryControls();

  try {
    if (removeRecord) {
      const { error } = await supabaseClient
        .from("movie_library")
        .delete()
        .eq("user_id", userId)
        .eq("movie_id", Number(record.id));

      if (error) {
        throw error;
      }

    } else {
      const { error } = await supabaseClient
        .from("movie_library")
        .upsert({
          user_id: userId,
          movie_id: Number(record.id),
          title: record.title,
          year: record.year,
          genre: record.genre,
          description: record.description,
          poster: record.poster,
          tmdb_rating: record.tmdbRating,
          vote_count: record.voteCount,
          url: record.url,
          watchlist: record.watchlist,
          watched: record.watched,
          rating: record.rating
        }, {
          onConflict: "user_id,movie_id"
        });

      if (error) {
        throw error;
      }
    }

    if (
      version !== libraryVersion ||
      currentUser?.id !== userId
    ) {
      return;
    }

    if (removeRecord) {
      delete library[record.id];
    } else {
      library[record.id] = record;
    }

    statusMessage.textContent =
      "Your movie collection has been saved.";

  } catch (error) {
    if (version !== libraryVersion) {
      return;
    }

    statusMessage.textContent =
      "Unable to save your movie. Please try again.";

    console.error("Database save error:", error.message);

    alert("Your movie could not be saved. Please try again.");

  } finally {
    if (version === libraryVersion) {
      recordSaving = false;
      refreshLibraryInterface();
    }
  }
}

function updateStats() {
  const records = Object.values(library);

  document.getElementById("watchlistCount").textContent =
    records.filter(movie => movie.watchlist).length;

  document.getElementById("watchedCount").textContent =
    records.filter(movie => movie.watched).length;

  document.getElementById("ratedCount").textContent =
    records.filter(movie => movie.rating > 0).length;
}

function normalizeMovie(item) {
  const year = item.release_date
    ? item.release_date.substring(0, 4)
    : "Unknown year";

  const movieGenres = (item.genre_ids || [])
    .map(id => genres[id])
    .filter(Boolean);

  const genre = movieGenres.length
    ? movieGenres.slice(0, 2).join(", ")
    : "Movie";

  return {
    id: String(item.id),
    title: item.title || "Untitled Movie",
    year,
    genre,
    description:
      item.overview ||
      "No description is available for this movie.",
    poster: item.poster_path
      ? `${IMAGE_URL}${item.poster_path}`
      : "",
    tmdbRating: Number(item.vote_average) || 0,
    voteCount: Number(item.vote_count) || 0,
    url: `https://www.themoviedb.org/movie/${item.id}`
  };
}

async function loadMovies(append = false) {
  if (append && (
    isLoading ||
    currentPage >= totalPages
  )) {
    return;
  }

  cancelMovieRequest();

  const requestNumber = searchNumber;
  const nextPage = append ? currentPage + 1 : 1;

  isLoading = true;

  if (!append) {
    movies = [];
    currentPage = 0;
    totalResults = 0;
    totalPages = 1;
    movieGrid.replaceChildren();
    resultsCount.textContent = "";
  }

  statusMessage.textContent = append
    ? "Loading more movies..."
    : "Loading movies...";

  loadMoreButton.disabled = true;

  if (!append) {
    loadMoreButton.hidden = true;
  }

  updateNavigation();

  const endpoint = currentQuery
    ? "/search/movie"
    : `/movie/${currentFilter}`;

  const parameters = {
    page: nextPage
  };

  if (currentQuery) {
    parameters.query = currentQuery;
    parameters.include_adult = false;
  }

  try {
    const request = tmdbRequest(endpoint, parameters);

    activeRequest = request;

    const data = await request;

    if (requestNumber !== searchNumber) {
      return;
    }

    tmdbConnected = true;

    const uniqueMovies = new Map();

    if (append) {
      for (const movie of movies) {
        uniqueMovies.set(movie.id, movie);
      }
    }

    for (const item of data.results || []) {
      if (item.id && item.title && !item.adult) {
        const movie = normalizeMovie(item);
        uniqueMovies.set(movie.id, movie);
      }
    }

    movies = [...uniqueMovies.values()];
    currentPage = Number(data.page) || nextPage;
    totalPages = Math.min(Number(data.total_pages) || 1, 500);
    totalResults = Number(data.total_results) || 0;

    statusMessage.textContent = "";
    isLoading = false;

    renderMovies();

  } catch (error) {
    if (requestNumber !== searchNumber) {
      return;
    }

    statusMessage.textContent = getErrorMessage(error);

    if (!append) {
      movieGrid.replaceChildren();
      resultsCount.textContent = "";
    }

  } finally {
    if (requestNumber === searchNumber) {
      activeRequest = null;
      isLoading = false;
      loadMoreButton.disabled = false;

      loadMoreButton.hidden =
        currentView !== "discover" ||
        currentPage === 0 ||
        currentPage >= totalPages;
    }
  }
}

function searchMovies(query) {
  currentQuery = query;
  currentView = "discover";

  updateNavigation();
  loadMovies();
}

function selectFilter(filter) {
  if (!Object.hasOwn(filterTitles, filter)) {
    return;
  }

  currentFilter = filter;
  currentQuery = "";
  currentView = "discover";
  searchInput.value = "";

  updateNavigation();
  loadMovies();
}

function updateNavigation() {
  document.querySelectorAll(".nav-btn[data-view]")
    .forEach(button => {
      const active = button.dataset.view === currentView;

      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

  document.querySelectorAll(".filter-btn")
    .forEach(button => {
      const active =
        !currentQuery &&
        button.dataset.filter === currentFilter;

      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

  discoverFilters.hidden = currentView !== "discover";

  if (currentView === "discover") {
    sectionTitle.textContent = currentQuery
      ? `Search Results for "${currentQuery}"`
      : filterTitles[currentFilter];
  }
}

function changeView(view) {
  cancelMovieRequest();

  currentView = view;
  statusMessage.textContent = "";

  if (view === "discover") {
    currentQuery = "";
    currentFilter = "popular";
    searchInput.value = "";

    updateNavigation();
    loadMovies();

    return;
  }

  updateNavigation();
  renderMovies();
}

function createMovieCard(movie) {
  const record = getRecord(movie);

  const card = document.createElement("button");

  card.type = "button";
  card.className = "movie-card";

  const posterWrap = document.createElement("div");

  posterWrap.className = "poster-wrap";

  const placeholder = document.createElement("span");

  placeholder.className = "poster-placeholder";
  placeholder.textContent = "No poster available";

  posterWrap.appendChild(placeholder);

  if (movie.poster) {
    const poster = document.createElement("img");

    poster.src = movie.poster;
    poster.alt = `${movie.title} poster`;
    poster.loading = "lazy";

    poster.onload = () => {
      placeholder.hidden = true;
    };

    poster.onerror = () => {
      poster.remove();
      placeholder.hidden = false;
    };

    posterWrap.appendChild(poster);
  }

  if (movie.voteCount > 0) {
    const ratingBadge = document.createElement("span");

    ratingBadge.className = "rating-badge";

    ratingBadge.textContent =
      `★ ${movie.tmdbRating.toFixed(1)}`;

    ratingBadge.title =
      "TMDB community rating out of 10";

    posterWrap.appendChild(ratingBadge);
  }

  if (record.watched || record.watchlist) {
    const badge = document.createElement("span");

    badge.className = "movie-badge";

    badge.textContent = record.watched
      ? "✓ Watched"
      : "★ Watchlist";

    posterWrap.appendChild(badge);
  }

  const body = document.createElement("div");

  body.className = "movie-card-body";

  const title = document.createElement("h3");

  title.textContent = movie.title;

  const meta = document.createElement("p");

  meta.textContent = `${movie.year} • ${movie.genre}`;

  body.append(title, meta);

  if (record.rating > 0) {
    const personalRating = document.createElement("p");

    personalRating.className = "personal-rating";

    personalRating.textContent =
      `My Rating: ${"★".repeat(record.rating)}${"☆".repeat(5 - record.rating)}`;

    body.appendChild(personalRating);
  }

  card.append(posterWrap, body);

  card.addEventListener("click", () => openMovie(movie));

  return card;
}

function renderMovies() {
  movieGrid.replaceChildren();

  let displayedMovies = [];

  if (currentView === "watchlist") {
    sectionTitle.textContent = "My Watchlist";

    displayedMovies = Object.values(library)
      .filter(movie => movie.watchlist);

  } else if (currentView === "watched") {
    sectionTitle.textContent = "Watched Movies";

    displayedMovies = Object.values(library)
      .filter(movie => movie.watched);

  } else {
    sectionTitle.textContent = currentQuery
      ? `Search Results for "${currentQuery}"`
      : filterTitles[currentFilter];

    displayedMovies = movies;
  }

  if (
    currentView !== "discover" &&
    (!authReady || libraryLoading || !libraryReady)
  ) {
    const message = document.createElement("p");

    message.className = "status-message";

    message.textContent =
      !authReady || libraryLoading
        ? "Loading your movie collection..."
        : "Unable to load your collection. Please refresh.";

    resultsCount.textContent = "";
    loadMoreButton.hidden = true;
    movieGrid.appendChild(message);

    return;
  }

  if (
    currentView === "discover" &&
    totalResults > displayedMovies.length
  ) {
    resultsCount.textContent =
      `Showing ${displayedMovies.length} of ${totalResults.toLocaleString()} movies`;

  } else {
    resultsCount.textContent =
      `${displayedMovies.length} movie${displayedMovies.length === 1 ? "" : "s"}`;
  }

  loadMoreButton.hidden =
    currentView !== "discover" ||
    currentPage === 0 ||
    currentPage >= totalPages;

  if (displayedMovies.length === 0) {
    const empty = document.createElement("p");

    empty.className = "status-message";

    if (currentView === "watchlist") {
      empty.textContent =
        "Your watchlist is empty. Discover movies to add some!";

    } else if (currentView === "watched") {
      empty.textContent =
        "You haven't marked any movies as watched yet.";

    } else if (!tmdbConnected) {
      empty.textContent =
        "Movie service is currently unavailable. Try again shortly.";

    } else if (isLoading) {
      return;

    } else {
      empty.textContent =
        "No movies found. Try searching for another title.";
    }

    movieGrid.appendChild(empty);

    return;
  }

  for (const movie of displayedMovies) {
    movieGrid.appendChild(createMovieCard(movie));
  }
}

function openMovie(movie) {
  selectedMovie = movie;

  document.getElementById("detailTitle").textContent =
    movie.title;

  document.getElementById("detailMeta").textContent =
    `${movie.year} • ${movie.genre}`;

  document.getElementById("detailRating").textContent =
    movie.voteCount > 0
      ? `★ ${movie.tmdbRating.toFixed(1)}/10 TMDB Rating (${movie.voteCount.toLocaleString()} votes)`
      : "Not yet rated on TMDB";

  document.getElementById("detailDescription").textContent =
    movie.description;

  const poster = document.getElementById("detailPoster");

  poster.alt = `${movie.title} poster`;
  poster.hidden = !movie.poster;

  poster.onerror = () => {
    poster.hidden = true;
  };

  if (movie.poster) {
    poster.src = movie.poster;
  } else {
    poster.removeAttribute("src");
  }

  const link = document.getElementById("detailLink");

  link.href =
    `https://www.themoviedb.org/movie/${movie.id}`;

  link.hidden = !movie.id;

  updateMovieDetails();
  updateLibraryControls();

  if (!movieDialog.open) {
    movieDialog.showModal();
  }
}

function updateMovieDetails() {
  if (!selectedMovie) {
    return;
  }

  const record = getRecord(selectedMovie);

  document.getElementById("watchlistButton").textContent =
    record.watchlist
      ? "✓ Remove from Watchlist"
      : "+ Add to Watchlist";

  document.getElementById("watchedButton").textContent =
    record.watched
      ? "✓ Mark as Unwatched"
      : "Mark as Watched";

  document.getElementById("ratingInput").value =
    String(record.rating || 0);
}

document.getElementById("watchlistButton")
  .addEventListener("click", () => {
    if (!selectedMovie) {
      return;
    }

    const record = getRecord(selectedMovie);

    record.watchlist = !record.watchlist;

    if (record.watchlist) {
      record.watched = false;
      record.rating = 0;
    }

    saveRecord(record);
  });

document.getElementById("watchedButton")
  .addEventListener("click", () => {
    if (!selectedMovie) {
      return;
    }

    const record = getRecord(selectedMovie);

    record.watched = !record.watched;

    if (record.watched) {
      record.watchlist = false;
    } else {
      record.rating = 0;
    }

    saveRecord(record);
  });

document.getElementById("ratingInput")
  .addEventListener("change", event => {
    if (!selectedMovie) {
      return;
    }

    const record = getRecord(selectedMovie);

    record.rating = Number(event.target.value);

    if (record.rating > 0) {
      record.watched = true;
      record.watchlist = false;
    }

    saveRecord(record);
  });

document.getElementById("closeDialog")
  .addEventListener("click", () => {
    movieDialog.close();
  });

movieDialog.addEventListener("click", event => {
  if (event.target === movieDialog) {
    movieDialog.close();
  }
});

movieDialog.addEventListener("close", () => {
  selectedMovie = null;
});

accountButton.addEventListener("click", () => {
  updateAccountInterface();

  if (!accountDialog.open) {
    accountDialog.showModal();
  }
});

document.getElementById("closeAccount")
  .addEventListener("click", () => {
    accountDialog.close();
  });

accountDialog.addEventListener("click", event => {
  if (event.target === accountDialog) {
    accountDialog.close();
  }
});

accountDialog.addEventListener("close", () => {
  passwordInput.value = "";
});

authForm.addEventListener("submit", loginAccount);

registerButton.addEventListener(
  "click",
  registerAccount
);

logoutButton.addEventListener(
  "click",
  logoutAccount
);

document.getElementById("settingsButton")
  .addEventListener("click", () => {
    apiStatus.textContent = tmdbConnected
      ? "Currently connected to TMDB."
      : "Not connected to TMDB.";

    apiKeyInput.value = "";

    settingsDialog.showModal();
  });

document.getElementById("closeSettings")
  .addEventListener("click", () => {
    settingsDialog.close();
  });

settingsDialog.addEventListener("click", event => {
  if (event.target === settingsDialog) {
    settingsDialog.close();
  }
});

searchForm.addEventListener("submit", event => {
  event.preventDefault();

  const query = searchInput.value.trim();

  if (query) {
    searchMovies(query);
  }
});

document.querySelectorAll(".nav-btn[data-view]")
  .forEach(button => {
    button.addEventListener("click", () => {
      changeView(button.dataset.view);
    });
  });

document.querySelectorAll(".filter-btn")
  .forEach(button => {
    button.addEventListener("click", () => {
      selectFilter(button.dataset.filter);
    });
  });

loadMoreButton.addEventListener("click", () => {
  loadMovies(true);
});

async function initialize() {
  updateStats();
  updateNavigation();
  updateAccountInterface();
  updateLibraryControls();

  apiKeyForm.style.display = "none";
  apiKeyInput.required = false;

  settingsDialog.querySelector("p").textContent =
    "MovieVault connects to TMDB automatically through Supabase.";

  settingsDialog.querySelector(".settings-note").textContent =
    "No personal API key is required.";

  const manageLink =
    settingsDialog.querySelector(".movie-link");

  if (manageLink) {
    manageLink.style.display = "none";
  }

  statusMessage.textContent =
    "Connecting to movie service...";

  await initializeAuthentication();

  await connectApi();

  if (currentView === "discover") {
    await loadMovies();
  }
}

initialize();
