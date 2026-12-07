export type VideoData = {
  id: string;
  type: "youtube" | "vimeo";
  useYoutubeNoCookie?: boolean;
};

export type ImageData = {
  caption: string;
  full: string;
  img: string;
  isMain: boolean;
  position: string;
  thumb: string;
  type: string;
  videoUrl: string | null;
};

/*
 * Réglages du changement de photos (voir showImages et preloadImages).
 * DESKTOP_VISIBLE_IMAGES : sur ordinateur, la grille de la galerie montre jusqu'à trois photos par
 * rangée ; quatre couvrent la première rangée et le début de la suivante. Sur mobile, la galerie
 * montre une photo à la fois.
 */
const SWAP_MAX_WAIT_MS = 8000;
const LOADING_DELAY_MS = 150;
const DESKTOP_VISIBLE_IMAGES = 4;
const PRELOAD_MAX_IMAGES = 40;

/*
 * Images en cours de chargement : un objet Image que plus rien ne référence peut être détruit par le
 * navigateur avant la fin de son téléchargement.
 */
const pendingImages = new Set<HTMLImageElement>();

function loadImage(url: string, priority: "high" | "low"): Promise<unknown> {
  if (!url) {
    return Promise.resolve();
  }
  const image = new Image();
  pendingImages.add(image);
  image.setAttribute("fetchpriority", priority);

  return new Promise((resolve) => {
    image.onload = image.onerror = resolve;
    image.src = url;
  }).finally(() => pendingImages.delete(image));
}

/* Photos visibles sans défiler. */
function visibleImages(images: ImageData[]): ImageData[] {
  return images.slice(0, Alpine.store("main").isMobile ? 1 : DESKTOP_VISIBLE_IMAGES);
}

export type GalleryType = {
  activeVideoType: string | false;
  initialImages: ImageData[];
  images: ImageData[];
  appendOnReceiveImages: boolean;
  loopVideo: boolean;
  vimeoPlayer: any;
  galleryLoading: boolean;
  galleryRequest: number;
  variantImagesPreloaded: boolean;
  eventListeners: Record<string, Function>;

  activateVideo(position: number): void;
  getVideoData(position: number): VideoData | false;
  initYoutubeAPI(videoData: VideoData, position: number): void;
  initVimeoVideo(videoData: VideoData, position: number): void;
  receiveImages(images: ImageData[]): void;
  showImages(images: ImageData[]): void;
  preloadImages(variants: ImageData[][]): void;
};

export const Gallery = (
  images: string,
  appendOnReceiveImages: boolean,
  loopVideo: boolean
) =>
  <GalleryType>{
    activeVideoType: false,
    initialImages: JSON.parse(images),
    images: JSON.parse(images),
    appendOnReceiveImages,
    loopVideo,
    vimeoPlayer: null,
    galleryLoading: false,
    galleryRequest: 0,
    variantImagesPreloaded: false,
    eventListeners: {
      ["@update-gallery.window"](event: CustomEvent) {
        const { productId, images } = event.detail || {};
        if (productId === this.productId) {
          this.receiveImages(images);
        }
      },
      ["@reset-gallery.window"](event: CustomEvent) {
        const { productId } = event.detail || {};
        if (productId === this.productId) {
          this.showImages(this.initialImages);
        }
      },
      ["@preload-gallery.window"](event: CustomEvent) {
        const { productId, variants } = event.detail || {};
        if (productId === this.productId) {
          this.preloadImages(variants);
        }
      },
    },

    activateVideo(position: number) {
      const videoData = this.getVideoData(position);

      if (!videoData) {
        return;
      }

      this.activeVideoType = videoData.type;

      if (videoData.type === "youtube") {
        this.initYoutubeAPI(videoData, position);
      } else if (videoData.type === "vimeo") {
        this.initVimeoVideo(videoData, position);
      }
    },

    getVideoData(position: number) {
      const image = this.images.find(
        (image) => Number(image.position) == position
      );
      const videoUrl = image ? image.videoUrl : false;

      if (!videoUrl) {
        return false;
      }

      let id,
        type,
        youtubeRegex,
        vimeoRegex,
        useYoutubeNoCookie = false;

      if (videoUrl.match(/youtube\.com|youtu\.be|youtube-nocookie.com/)) {
        id = videoUrl.replace(/^\/(embed\/|v\/)?/, "").replace(/\/.*/, "");
        type = "youtube";

        youtubeRegex =
          /^.*(?:(?:youtu\.be\/|v\/|vi\/|u\/\w\/|embed\/)|(?:(?:watch)?\?v(?:i)?=|\&v(?:i)?=))([^#\&\?]*).*/;
        id = videoUrl.match(youtubeRegex)?.[1];

        if (videoUrl.match(/youtube-nocookie.com/)) {
          useYoutubeNoCookie = true;
        }
      } else if (videoUrl.match(/vimeo\.com/)) {
        type = "vimeo";
        vimeoRegex = new RegExp(
          [
            "https?:\\/\\/(?:www\\.|player\\.)?vimeo.com\\/(?:channels\\/(?:\\w+\\/)",
            "?|groups\\/([^\\/]*)\\/videos\\/|album\\/(\\d+)\\/video\\/|video\\/|)(\\d+)(?:$|\\/|\\?)",
          ].join("")
        );
        id = videoUrl.match(vimeoRegex)?.[3];
      }

      return id && type
        ? {
            id: id,
            type: type,
            useYoutubeNoCookie: useYoutubeNoCookie,
          }
        : false;
    },

    initYoutubeAPI(videoData: VideoData, position: number) {
      const isMobile = Alpine.store('main').isMobile;

      if (!window?.YT) {
        const loadYoutubeAPI = document.createElement("script");
        loadYoutubeAPI.src = "https://www.youtube.com/iframe_api";
        loadYoutubeAPI.id = "loadYoutubeAPI";
        const firstScriptTag = document.getElementsByTagName("script")[0];
        firstScriptTag.parentNode?.insertBefore(loadYoutubeAPI, firstScriptTag);
      }

      const initializePlayer = () => {
        const params = {
          autoplay: true,
        };

        const host = videoData.useYoutubeNoCookie
          ? "https://www.youtube-nocookie.com"
          : "https://www.youtube.com";

        const ytPlayer = window.YT as {
          Player: new (elementId: string, options: any) => any;
        };
        window[`youtubePlayer-${position}`] = new ytPlayer.Player(
          `${isMobile ? 'mobile' : 'desktop'}-youtube-player-${position}`,
          {
            host: host,
            videoId: videoData.id,
            playerVars: params,
          }
        );
      };

      if (window.YT && window.YT.Player) {
        initializePlayer();
      } else {
        const previousOnYouTubeIframeAPIReady = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = function () {
          if (previousOnYouTubeIframeAPIReady) {
            previousOnYouTubeIframeAPIReady();
          }
          initializePlayer();
        };
      }
    },

    initVimeoVideo(videoData: VideoData, position: number) {
      const isMobile = Alpine.store('main').isMobile;
      let additionalParams = "&autoplay=1";
      let src = "";

      const timestamp = new Date().getTime();
      const vimeoContainer = document.getElementById(
        `${isMobile ? 'mobile' : 'desktop'}-vimeo-player-${position}`
      );
      const videoId = videoData.id;

      if (!vimeoContainer || !videoId) return;

      if (this.loopVideo) {
        additionalParams += "&loop=1";
      }
      src =
        "https://player.vimeo.com/video/" +
        videoId +
        "?api=1&player_id=vimeo" +
        videoId +
        timestamp +
        additionalParams;
      vimeoContainer.innerHTML = `<iframe id="${"vimeo" + videoId + timestamp}"
                        src="${src}"
                        width="640" height="360"
                        webkitallowfullscreen
                        mozallowfullscreen
                        allowfullscreen
                        referrerPolicy="origin"
                        allow="autoplay"
                        class="object-center w-full h-full object-fit"
                     ></iframe>`;

      this.vimeoPlayer = vimeoContainer.childNodes[0];
    },

    receiveImages(images: ImageData[]) {
      if (this.appendOnReceiveImages) {
        const newImages = images.filter(
          (img) => !this.initialImages.find((image) => image.img === img.img)
        );

        if (newImages.length) {
          this.showImages([...newImages, ...this.initialImages]);
        } else {
          this.showImages(this.initialImages);
        }
      } else {
        this.showImages(images);
      }
    },

    /*
     * La galerie garde ses balises img et ne change que leur adresse : tant que la nouvelle photo n'est
     * pas téléchargée, le navigateur continue d'afficher l'ancienne, et la galerie montrerait un mélange
     * des deux déclinaisons pendant parfois plusieurs secondes. Les photos visibles sont donc chargées
     * avant le changement, pendant au plus SWAP_MAX_WAIT_MS (au-delà, une requête bloquée ne doit pas
     * figer la galerie). Pendant l'attente, galleryLoading affiche une roue sur la photo principale
     * (Magento_Catalog::product/view/gallery-loading.phtml), seulement au-delà de LOADING_DELAY_MS pour
     * qu'elle ne clignote pas quand les photos sont déjà en cache. Seule la dernière demande compte
     * (galleryRequest) : le visiteur peut enchaîner plusieurs choix, depuis le formulaire de la page ou
     * depuis le panneau d'options mobile, avant que les photos du premier soient arrivées.
     */
    showImages(images: ImageData[]) {
      const request = ++this.galleryRequest;
      const loadingTimer = setTimeout(() => {
        if (request === this.galleryRequest) {
          this.galleryLoading = true;
        }
      }, LOADING_DELAY_MS);
      const loads = visibleImages(images).map((image) => loadImage(image.img, "high"));
      const maxWait = new Promise((resolve) => setTimeout(resolve, SWAP_MAX_WAIT_MS));

      Promise.race([Promise.all(loads), maxWait]).then(() => {
        clearTimeout(loadingTimer);
        if (request === this.galleryRequest) {
          this.images = images;
          this.galleryLoading = false;
        }
      });
    },

    /*
     * Appelé quand le visiteur approche du choix de déclinaison (survol ou focus du bloc d'options, qui
     * envoie l'événement preload-gallery avec les photos de chaque déclinaison) : les photos sont dans le
     * cache du navigateur avant qu'il choisisse, et la galerie change aussitôt. Une seule fois par galerie,
     * en priorité basse pour ne pas retarder les photos d'un choix fait entre-temps, et rien quand le
     * visiteur a demandé à économiser ses données. Les photos sont prises rang par rang (la première de
     * chaque déclinaison, puis la deuxième, etc.) : la limite PRELOAD_MAX_IMAGES écarte ainsi des photos
     * secondaires, pas des déclinaisons entières. Le nom diffère de preloadVariantImages des blocs
     * d'options : ceux-ci sont rendus à l'intérieur du composant Gallery, et avec le même nom leur
     * x-on:pointerenter appellerait cette méthode-ci avec l'événement souris.
     */
    preloadImages(variants: ImageData[][]) {
      if (this.variantImagesPreloaded || (navigator as any).connection?.saveData) {
        return;
      }
      this.variantImagesPreloaded = true;
      const visible = variants.map((images) => visibleImages(images));
      const urls = new Set<string>();
      for (let rank = 0; rank < DESKTOP_VISIBLE_IMAGES; rank++) {
        visible.forEach((images) => images[rank]?.img && urls.add(images[rank].img));
      }
      Array.from(urls).slice(0, PRELOAD_MAX_IMAGES).forEach((url) => loadImage(url, "low"));
    },
  };
