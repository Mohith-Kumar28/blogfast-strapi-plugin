/** BlogFast logo mark, using currentColor so both light and dark themes show it. */
export const Logo = () => (
  <svg viewBox="0 0 64 64" width="32" height="32" aria-hidden="true">
    <g transform="translate(0 0) scale(1.1428571428571428) translate(-6 -3)">
      <g>
        <mask id="blogfast-nib" maskUnits="userSpaceOnUse" x="0" y="0" width="70" height="70">
          <rect width="70" height="70" fill="#fff" />
          <path d="M17.5 39a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0Z" />
          <path d="M9.91 8.56L22.94 40.02L27.06 37.98L10 8.52Z" />
        </mask>
        <path
          fill="currentColor"
          mask="url(#blogfast-nib)"
          d="M8 39A17 17 0 1 0 35.17 25.38L8.4 5.4ZM6.4 5.4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z"
        />
        <path fill="#2d51f0" d="M47 49a7 7 0 1 0 14 0a7 7 0 1 0 -14 0Z" />
      </g>
    </g>
  </svg>
);
