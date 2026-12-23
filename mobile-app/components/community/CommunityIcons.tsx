import React from 'react';
import Svg, { Path } from 'react-native-svg';

/** Speech-bubble outline (comment). */
export const CommentIcon = ({ size = 18, color = '#5B7083' }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 18 18" fill="none">
    <Path
      d="M10.5345 1.68133L7.42352 1.67383H7.42202C4.14152 1.67383 1.57202 4.24408 1.57202 7.52533C1.57202 10.5988 3.96152 12.9298 7.17077 13.0528V15.9238C7.17077 16.0048 7.20377 16.1383 7.26077 16.2261C7.36727 16.3948 7.54877 16.4863 7.73477 16.4863C7.83827 16.4863 7.94252 16.4578 8.03627 16.3978C8.23427 16.2718 12.891 13.2928 14.1023 12.2683C15.5288 11.0608 16.3823 9.29083 16.3845 7.53433V7.52158C16.38 4.24633 13.812 1.68133 10.5345 1.68058V1.68133ZM13.3748 11.4103C12.5243 12.1303 9.72827 13.9641 8.29577 14.8926V12.5023C8.29577 12.1918 8.04452 11.9398 7.73327 11.9398H7.43627C4.69127 11.9398 2.69777 10.0828 2.69777 7.52533C2.69777 4.87483 4.77377 2.79883 7.42277 2.79883L10.533 2.80633H10.5345C13.1835 2.80633 15.2595 4.88083 15.261 7.52833C15.2588 8.96083 14.5545 10.4113 13.3755 11.4103H13.3748Z"
      fill={color}
    />
  </Svg>
);

/** Heart. Outline by default; `filled` paints it solid (the liked state). */
export const HeartIcon = ({ size = 18, color = '#6B6B6B', filled = false }: { size?: number; color?: string; filled?: boolean }) => (
  <Svg width={size} height={size} viewBox="0 0 18 18" fill="none">
    <Path
      d="M12.483 2.54297C14.3376 2.54297 16.0358 4.30655 16.0358 6.35938C16.0357 8.57254 14.7294 10.916 13.1227 12.7432C12.3265 13.6485 11.4759 14.4042 10.7164 14.9316C10.3365 15.1955 9.98674 15.3973 9.6842 15.5322C9.37512 15.67 9.14653 15.7238 8.99963 15.7266H8.97815C8.83079 15.7194 8.60836 15.6649 8.31311 15.5332C8.01084 15.3983 7.66131 15.1972 7.28186 14.9336C6.52232 14.406 5.67083 13.6498 4.87463 12.7441C3.26812 10.9167 1.96252 8.57242 1.96252 6.3584C1.96256 4.3064 3.66215 2.54297 5.51526 2.54297C6.98452 2.54319 8.00896 3.559 8.59143 4.37988L8.99963 4.95508L9.40686 4.37988C9.98794 3.56037 11.0129 2.54297 12.483 2.54297Z"
      stroke={color}
      fill={filled ? color : 'none'}
    />
  </Svg>
);

/** Little message-with-heart used on the home "My Community" pill. */
export const CommunityBubbleIcon = ({ size = 20, color = '#FFFFFF' }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 3C7.03 3 3 6.58 3 11c0 2.2 1 4.2 2.64 5.65L5 21l4.23-2.2c.89.13 1.82.2 2.77.2 4.97 0 9-3.58 9-8s-4.03-8-9-8Z"
      stroke={color}
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
    <Path
      d="M12 14.6s-3-1.9-3-3.9c0-1 .8-1.8 1.7-1.8.6 0 1 .3 1.3.8.3-.5.7-.8 1.3-.8.9 0 1.7.8 1.7 1.8 0 2-3 3.9-3 3.9Z"
      stroke={color}
      strokeWidth={1.3}
      strokeLinejoin="round"
    />
  </Svg>
);

/** Round speech bubble with lines ("My Chats"). */
export const ChatBubbleIcon = ({ size = 22, color = '#FFFFFF' }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 21a9 9 0 1 0-8.06-5L3 21l5-.94A8.96 8.96 0 0 0 12 21Z"
      stroke={color}
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
    <Path d="M8.5 10.5h7M8.5 14h4.5" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
  </Svg>
);
